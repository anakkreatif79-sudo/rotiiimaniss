"""Optional private Instagram API adapter for the Roti Manis Netlify backend.

Only the server-side Netlify function calls this service. Never expose the
Instagram credentials or SERVICE_API_KEY in the browser.
"""
from __future__ import annotations

import base64
import mimetypes
import os
import secrets
import shutil
import subprocess
import tempfile
import threading
import time
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware

from instagrapi import Client

app = FastAPI(title="Roti Manis Instagram Adapter", docs_url=None, redoc_url=None)
_cors_origins = [
    value.strip()
    for value in os.getenv("CORS_ORIGINS", "https://roti-manis.netlify.app").split(",")
    if value.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_methods=["GET", "OPTIONS"],
    allow_headers=["X-API-Key", "Content-Type"],
)
_client: Client | None = None
_client_lock = threading.RLock()
_tt_dlp_lock = threading.Lock()
_tt_story_files: dict[str, tuple[Path, float]] = {}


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
        if bool(username) != bool(password):
            raise HTTPException(
                status_code=503,
                detail="Isi IG_USERNAME dan IG_PASSWORD bersama-sama, atau kosongkan keduanya untuk mode publik tanpa login.",
            )

        # Public-only mode is the default: no Instagram account or password is
        # required. Instagrapi first tries Instagram's public web endpoints.
        # Credentials are optional and are only used when the operator chooses
        # to configure an account they control for content they are allowed to see.
        client = Client(request_timeout=25, public_request_retries_count=1)
        if not username:
            _client = client
            return _client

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



def instaloader_story_fallback(username: str) -> list[dict[str, str]]:
    """Use the official open-source Instaloader library when an authorized IG session exists."""
    ig_username = os.getenv("IG_USERNAME", "").strip()
    ig_password = os.getenv("IG_PASSWORD", "")
    if not ig_username:
        raise RuntimeError("Instaloader fallback memerlukan IG_USERNAME dan sesi/password akun layanan yang kamu kendalikan.")

    try:
        import instaloader
    except Exception as exc:
        raise RuntimeError("Library Instaloader belum terpasang pada service.") from exc

    loader = instaloader.Instaloader(
        quiet=True,
        download_pictures=False,
        download_videos=False,
        download_video_thumbnails=False,
        save_metadata=False,
        compress_json=False,
    )
    session_path = Path(os.getenv("INSTALOADER_SESSION_PATH", "/tmp/roti-manis-instaloader.session"))
    session_b64 = os.getenv("INSTALOADER_SESSION_B64", "").strip()
    try:
        if session_b64:
            try:
                session_bytes = base64.b64decode(session_b64, validate=True)
            except Exception as exc:
                raise RuntimeError("INSTALOADER_SESSION_B64 bukan Base64 yang valid.") from exc
            session_path.parent.mkdir(parents=True, exist_ok=True)
            session_path.write_bytes(session_bytes)
            loader.load_session_from_file(ig_username, str(session_path))
        elif session_path.is_file():
            loader.load_session_from_file(ig_username, str(session_path))
        elif ig_password:
            loader.login(ig_username, ig_password)
            session_path.parent.mkdir(parents=True, exist_ok=True)
            loader.save_session_to_file(str(session_path))
        else:
            raise RuntimeError("Instaloader memerlukan IG_PASSWORD atau INSTALOADER_SESSION_B64 untuk login.")

        profile = instaloader.Profile.from_username(loader.context, username)
        items: list[dict[str, str]] = []
        for story in loader.get_stories(userids=[int(profile.userid)]):
            for story_item in story.get_items():
                is_video = bool(getattr(story_item, "is_video", False))
                url = as_url(getattr(story_item, "video_url", None) if is_video else getattr(story_item, "url", None))
                cover = as_url(getattr(story_item, "url", None))
                if url:
                    items.append({"type": "video" if is_video else "image", "url": url, "cover": cover or url})
        if not items:
            raise RuntimeError("Tidak ada Story aktif yang terlihat oleh sesi Instagram layanan.")
        return items
    except Exception as exc:
        message = str(exc).lower()
        if "login" in message or "checkpoint" in message or "challenge" in message or "two_factor" in message:
            raise RuntimeError("Instaloader tidak dapat memakai sesi. Login/Challenge/2FA harus diselesaikan secara resmi pada akun layanan.") from exc
        if "429" in message or "too many" in message or "please wait" in message:
            raise RuntimeError("Instagram membatasi sesi Instaloader. Tunggu sebelum mencoba lagi.") from exc
        raise RuntimeError("Instaloader gagal mengambil Story. Pastikan akun layanan memang dapat melihat Story tersebut.") from exc


def _tiktok_cookie_file() -> Path | None:
    value = os.getenv("TIKTOK_COOKIES_B64", "").strip()
    if not value:
        return None
    try:
        payload = base64.b64decode(value, validate=True)
    except Exception as exc:
        raise HTTPException(status_code=503, detail="TIKTOK_COOKIES_B64 bukan Base64 yang valid.") from exc
    if len(payload) > 2_000_000:
        raise HTTPException(status_code=413, detail="File cookie TikTok terlalu besar.")
    path = Path("/tmp/roti-manis-tiktok-cookies.txt")
    path.write_bytes(payload)
    path.chmod(0o600)
    return path


def _cleanup_tiktok_story_files() -> None:
    now = time.time()
    expired = [token for token, (_, expires) in _tt_story_files.items() if expires <= now]
    for token in expired:
        path, _ = _tt_story_files.pop(token)
        try:
            path.unlink(missing_ok=True)
        except Exception:
            pass


def _run_ttdlp(target: str, base_url: str) -> dict[str, Any]:
    binary = shutil.which("tt-dlp")
    if not binary:
        raise HTTPException(status_code=503, detail="Fallback tt-dlp belum tersedia pada service. Periksa build log Render.")
    root = Path(tempfile.mkdtemp(prefix="roti-manis-tt-story-"))
    args = [binary, "--output", str(root), "--limit", "1", "--sleep", "0"]
    cookies = _tiktok_cookie_file()
    if cookies:
        args.extend(["--cookies", str(cookies)])
    args.append(target)

    try:
        with _tt_dlp_lock:
            completed = subprocess.run(
                args,
                cwd=str(root),
                capture_output=True,
                text=True,
                timeout=34,
                check=False,
                env={**os.environ, "HOME": "/tmp", "XDG_CONFIG_HOME": "/tmp/.config"},
            )
        # tt-dlp places active stories in a dedicated stories/ directory.
        media_files = [
            path for path in root.rglob("*")
            if path.is_file()
            and "stories" in [part.lower() for part in path.parts]
            and path.suffix.lower() in {".mp4", ".mov", ".jpg", ".jpeg", ".png", ".webp"}
        ]
        if not media_files:
            # A directly shared Story URL may be stored without the profile stories/ subfolder.
            if target.startswith("https://www.tiktok.com/") and "/story/" in target:
                media_files = [
                    path for path in root.rglob("*")
                    if path.is_file() and path.suffix.lower() in {".mp4", ".mov", ".jpg", ".jpeg", ".png", ".webp"}
                ]
        if not media_files:
            tail = (completed.stderr or completed.stdout or "").strip().splitlines()[-2:]
            detail = " ".join(tail)
            if completed.returncode != 0 and detail:
                raise HTTPException(status_code=502, detail="tt-dlp gagal membaca Story TikTok. Periksa cookie/akses akun. " + detail[:220])
            raise HTTPException(status_code=404, detail="tt-dlp tidak menemukan Story aktif. Story akun mungkin tidak aktif atau TikTok meminta cookie login.")

        _cleanup_tiktok_story_files()
        items: list[dict[str, str]] = []
        media_files.sort(key=lambda path: path.stat().st_mtime, reverse=True)
        for path in media_files[:30]:
            token = secrets.token_urlsafe(24)
            _tt_story_files[token] = (path, time.time() + 1800)
            url = base_url.rstrip("/") + "/tiktok-story-file/" + token
            mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
            kind = "video" if mime.startswith("video/") else "image"
            items.append({"type": kind, "url": url, "cover": url})
        return {"items": items, "source": "tt-dlp"}
    except subprocess.TimeoutExpired as exc:
        raise HTTPException(status_code=504, detail="tt-dlp melewati batas waktu. Coba ulangi atau ekspor cookie TikTok yang masih aktif.") from exc
    finally:
        # Media files are intentionally retained in /tmp for 30 minutes so the browser can download them.
        # Remove only the empty working directory on failure; cache entries point into this directory.
        pass


@app.get("/health")
def health() -> dict[str, Any]:
    try:
        import instaloader  # noqa: F401
        has_instaloader = True
    except Exception:
        has_instaloader = False
    return {
        "ok": True,
        "service": "roti-manis-media-companion",
        "features": {
            "instagram_adapter": True,
            "instagram_story_session": bool(os.getenv("IG_USERNAME") and (os.getenv("IG_PASSWORD") or os.getenv("INSTALOADER_SESSION_B64"))),
            "instaloader_installed": has_instaloader,
            "tiktok_story_downloader": bool(shutil.which("tt-dlp")),
            "tiktok_story_cookie": bool(os.getenv("TIKTOK_COOKIES_B64")),
        },
    }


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


@app.get("/stories", dependencies=[Depends(require_api_key)])
def instagram_stories(username: str = Query(min_length=1, max_length=64)) -> dict[str, Any]:
    """Return currently active stories visible to the configured public/session client."""
    username = username.strip().lstrip("@").split("/")[0]
    if not username or any(char.isspace() for char in username):
        raise HTTPException(status_code=400, detail="Username Instagram tidak valid.")

    errors: list[str] = []
    try:
        client = get_client()
        user_id = client.user_id_from_username(username)
        stories = client.user_stories(str(user_id), amount=100)
        items: list[dict[str, str]] = []
        for story in stories:
            media_type = int(getattr(story, "media_type", 0) or 0)
            video_url = as_url(getattr(story, "video_url", None))
            image_url = as_url(getattr(story, "thumbnail_url", None))
            if media_type == 2 and video_url:
                items.append({"type": "video", "url": video_url, "cover": image_url or video_url})
            elif image_url:
                items.append({"type": "image", "url": image_url, "cover": image_url})
        if items:
            return {"items": items, "source": "instagrapi"}
        errors.append("Instagrapi: tidak ada Story aktif pada sesi publik")
    except Exception as exc:
        errors.append("Instagrapi: " + str(exc)[:180])

    try:
        items = instaloader_story_fallback(username)
        if items:
            return {"items": items, "source": "instaloader"}
    except Exception as exc:
        errors.append("Instaloader: " + str(exc)[:180])

    raise HTTPException(
        status_code=502,
        detail="Story Instagram belum dapat diakses. Instagram bisa mewajibkan sesi login; gunakan akun layanan yang memang berhak melihat Story atau Apify sebagai fallback. " + " | ".join(errors),
    )


@app.get("/tiktok-stories", dependencies=[Depends(require_api_key)])
def tiktok_stories(username: str = Query(min_length=1, max_length=64), request: Request = None) -> dict[str, Any]:
    username = username.strip().lstrip("@").split("/")[0]
    if not username or not all(char.isalnum() or char in "._" for char in username):
        raise HTTPException(status_code=400, detail="Username TikTok tidak valid.")
    base_url = os.getenv("RENDER_EXTERNAL_URL", "").strip() or (str(request.base_url) if request else "")
    return _run_ttdlp("@" + username, base_url)


@app.get("/tiktok-story-link", dependencies=[Depends(require_api_key)])
def tiktok_story_link(url: str = Query(min_length=16, max_length=2048), request: Request = None) -> dict[str, Any]:
    from urllib.parse import urlparse
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.hostname not in {"www.tiktok.com", "tiktok.com", "m.tiktok.com"} or "/story/" not in parsed.path:
        raise HTTPException(status_code=400, detail="Link Story TikTok tidak valid.")
    base_url = os.getenv("RENDER_EXTERNAL_URL", "").strip() or (str(request.base_url) if request else "")
    return _run_ttdlp(url, base_url)


@app.get("/tiktok-story-file/{token}")
def tiktok_story_file(token: str):
    _cleanup_tiktok_story_files()
    entry = _tt_story_files.get(token)
    if not entry:
        raise HTTPException(status_code=404, detail="File Story sudah kedaluwarsa. Ambil Story lagi dari Roti Manis.")
    path, expires = entry
    if expires <= time.time() or not path.is_file():
        _tt_story_files.pop(token, None)
        raise HTTPException(status_code=404, detail="File Story sudah tidak tersedia.")
    return FileResponse(path, filename=path.name, media_type=mimetypes.guess_type(path.name)[0] or "application/octet-stream")
