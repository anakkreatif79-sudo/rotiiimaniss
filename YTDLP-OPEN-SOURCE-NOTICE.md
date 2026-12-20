# Open-source media engine notice

Roti Manis integrates the official `yt-dlp` project as a server-side media extraction engine for public TikTok and Instagram URLs.

- Upstream repository: https://github.com/yt-dlp/yt-dlp
- Official release used by this build: `2026.12.12`
- Release asset: `yt-dlp_linux` (Linux x86_64)
- SHA-256 verified during the Netlify build: `57fb976d662123be366065e364f0f4a8924007c2988c7b1ca3b309201333cc7a`
- Project license: Unlicense. The PyInstaller release binary also bundles third-party components; consult the official release's `THIRD_PARTY_LICENSES.txt` and upstream release notes for the full component notices.

The binary is downloaded from the official GitHub release during the Netlify Git build. The installer verifies the checksum and executable format before placing it in `netlify/functions/vendor/`. `netlify.toml` includes that path only in the server-side Function bundle. The binary is not placed in the browser's public directory and is intentionally excluded from Git by `.gitignore`.

The project uses yt-dlp as an extractor, not as a promise of unrestricted access. Extraction works only when the source platform allows the request. It does not bypass account privacy, age gates, login requirements, deleted content, or regional restrictions. Instagram and TikTok can change their web endpoints or rate-limit Netlify's shared IP ranges. Users are responsible for respecting copyright, platform terms, and content owners' rights.
