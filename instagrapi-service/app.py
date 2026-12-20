"""Optional private Instagram API adapter for the Roti Manis Netlify backend.

Only the server-side Netlify function calls this service. Never expose the
Instagram credentials or SERVICE_API_KEY in the browser.
"""
from __future__ import annotations

import os
import secrets
import threading
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Query

from instagrapi import Client

app = FastAPI(title="Roti Manis Instagram Adapter", docs_url=None, redoc_url=None)
_client: Client | None = None
_client_lock = threading.RLock()


def require_api_key(x_api_key: str = Header(default="")) -> None:
    expected = os.getenv("SERVICE_API_KEY", "")
    if not expected:
        raise HTTPException(status_code=503, detail="SERVICE_API_KEY belum diatur pada layanan Instagram.")
    if not x_api_key or not secrets.compare_digest(x_api_key, expected):
        raise HTTPException(status_code=401, detail="Kunci layanan tidak valid.")


def get_client() -> Client:
    """Create one authenticated client per worker and persist refreshed settings."""
    global _client
    with _client_lock:
        if _client is not None:
            return _client

        username = os.getenv("IG_USERNAME", "").strip()
        password = os.getenv("IG_PASSWORD", "")
        if not username or not password:
            raise HTTPException(
                status_code=503,
                detail="IG_USERNAME dan IG_PASSWORD belum diatur pada layanan Instagram.",
            )

        client = Client(request_timeout=20, public_request_retries_count=1)
        session_path = Path(os.getenv("IG_SESSION_PATH", "/tmp/roti-manis-ig-session.json"))
        try:
            if session_path.is_file():
                client.set_settings(client.load_settings(str(session_path)))
            client.login(username, password)
            session_path.parent.mkdir(parents=True, exist_ok=True)
            client.dump_settings(str(session_path))
        except Exception as exc:  # do not leak credentials or raw request headers
            message = str(exc).lower()
            if "challenge" in message or "two_factor" in message or "verification" in message:
                detail = "Instagram meminta verifikasi/2FA. Selesaikan verifikasi akun pada Instagram, lalu coba lagi."
            elif "bad_password" in message or "login_required" in message:
                detail = "Login Instagram ditolak. Periksa akun dan sesi yang disimpan."
            elif "rate" in message or "429" in message or "please_wait" in message:
                detail = "Instagram sedang membatasi permintaan. Coba lagi nanti."
            else:
                detail = "Layanan Instagram gagal membuat sesi. Periksa log layanan untuk detail teknis."
            raise HTTPException(status_code=502, detail=detail) from exc

        _client = client
        return _client


def as_url(value: Any) -> str | None:
    if value is None:
        return None
    value = str(value)
    return value if value.startswith("https://") else None


def best_image(media: Any) -> str | None:
    versions = getattr(media, "image_versions2", None)
    candidates = getattr(versions, "candidates", None) or []
    if candidates:
        best = max(candidates, key=lambda item: (getattr(item, "width", 0) or 0) * (getattr(item, "height", 0) or 0))
        url = as_url(getattr(best, "url", None))
        if url:
            return url
    return as_url(getattr(media, "thumbnail_url", None))


def media_items(media: Any) -> list[dict[str, str]]:
    resources = getattr(media, "resources", None) or []
    items: list[dict[str, str]] = []
    if resources:
        for resource in resources:
            video_url = as_url(getattr(resource, "video_url", None))
            image_url = as_url(getattr(resource, "thumbnail_url", None))
            if video_url:
                items.append({"type": "video", "url": video_url})
            elif image_url:
                items.append({"type": "image", "url": image_url})
        if items:
            return items

    video_url = as_url(getattr(media, "video_url", None))
    if video_url:
        return [{"type": "video", "url": video_url}]

    image_url = best_image(media)
    if image_url:
        return [{"type": "image", "url": image_url}]
    return []


@app.get("/health")
def health() -> dict[str, bool]:
    return {"ok": True}


@app.get("/download", dependencies=[Depends(require_api_key)])
def download_instagram(url: str = Query(min_length=12, max_length=2048)) -> dict[str, Any]:
    if "instagram.com" not in url.lower():
        raise HTTPException(status_code=400, detail="Masukkan URL Instagram yang valid.")
    client = get_client()
    try:
        media_pk = client.media_pk_from_url(url)
        media = client.media_info(media_pk, use_cache=False)
        items = media_items(media)
        if not items:
            raise HTTPException(status_code=404, detail="Media Instagram tidak menyediakan file yang bisa diunduh.")
        return {
            "platform": "instagram",
            "title": getattr(media, "caption_text", "") or getattr(media, "title", "") or "",
            "author": getattr(getattr(media, "user", None), "full_name", "") or "",
            "handle": getattr(getattr(media, "user", None), "username", "") or "",
            "cover": best_image(media) or (items[0]["url"] if items else None),
            "items": items,
        }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Instagrapi gagal mengambil postingan. Pastikan postingan bisa diakses oleh akun layanan.") from exc


@app.get("/profile", dependencies=[Depends(require_api_key)])
def instagram_profile(username: str = Query(min_length=1, max_length=64)) -> dict[str, Any]:
    username = username.strip().lstrip("@").split("/")[0]
    if not username or any(char.isspace() for char in username):
        raise HTTPException(status_code=400, detail="Username Instagram tidak valid.")
    client = get_client()
    try:
        user = client.user_info_by_username(username)
    except Exception as exc:
        raise HTTPException(status_code=404, detail="Profil tidak ditemukan atau tidak dapat diakses oleh akun layanan.") from exc

    posts: list[dict[str, str]] = []
    try:
        medias = client.user_medias(str(user.pk), amount=18)
        for media in medias:
            items = media_items(media)
            if not items:
                continue
            code = getattr(media, "code", "")
            if not code:
                continue
            is_reel = getattr(media, "product_type", "") == "clips"
            path = "reel" if is_reel else "p"
            cover = best_image(media) or items[0]["url"]
            posts.append({
                "cover": cover,
                "title": getattr(media, "caption_text", "") or "",
                "url": f"https://www.instagram.com/{path}/{code}/",
            })
    except Exception:
        # Keep profile details available even if the target's media list is restricted.
        posts = []

    return {
        "user": {
            "handle": user.username,
            "name": user.full_name,
            "avatar": as_url(user.profile_pic_url_hd) or as_url(user.profile_pic_url),
            "bio": user.biography or "",
            "verified": bool(user.is_verified),
            "priv": bool(user.is_private),
            "stats": {
                "Pengikut": int(user.follower_count or 0),
                "Mengikuti": int(user.following_count or 0),
                "Postingan": int(user.media_count or 0),
            },
        },
        "posts": posts,
    }
