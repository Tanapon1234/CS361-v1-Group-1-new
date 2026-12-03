"""Upload the V1 profile images (#426) to the lecturers in the database, through the API.

The V1 snapshot (build/v1/serving/faculties/*.json) names each lecturer's photo on
cs.sci.tu.ac.th. That site blocks scripted downloads (bot protection), so a person saves
the photos from a browser first: `--page` writes one HTML page with all of them; open it
and use "Save page as... Web page, complete". The photos land in a folder next to the
saved page, under their original file names, which is how this script matches them.

    cd backend
    uv run python -m scripts.import_v1_images --page /tmp/v1-photos.html
    uv run python -m scripts.import_v1_images --images-dir "/path/v1-photos_files" \
        --base-url https://<api>                  # dev headers (dev auth on)
    CS361_ID_TOKEN=<admin ID token> uv run python -m scripts.import_v1_images \
        --images-dir ... --base-url https://<api>  # dev auth off: an admin's Cognito token

Lecturers are matched by email. One that already has a profile image is skipped, so it is
safe to run again. The upload goes through profile-image/presign, a presigned S3 POST and
profile-image/complete, so the API's type and size checks apply.
"""

import argparse
import html
import json
import mimetypes
import os
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

import httpx2

from scripts.api import SCRIPT_HEADERS

SOURCE = Path(__file__).resolve().parents[2] / "build" / "v1" / "serving" / "faculties"
V3 = "/api/v3"
TYPES = {"image/jpeg", "image/png", "image/webp"}


def photos() -> list[dict[str, str]]:
    """name, email and image URL of each V1 lecturer that has a photo"""
    found = []
    for path in sorted(SOURCE.glob("*.json")):
        faculty = json.loads(path.read_text(encoding="utf-8"))
        url = (faculty.get("profile_image") or {}).get("url")
        if url:
            found.append(
                {"name": faculty["name"]["th"], "email": faculty["contact"]["email"], "url": url}
            )
    return found


def file_name(url: str) -> str:
    return unquote(Path(urlparse(url).path).name)


def write_page(target: Path, items: list[dict[str, str]]) -> None:
    cells = "\n".join(
        f'<figure><img src="{html.escape(item["url"])}" width="160">'
        f"<figcaption>{html.escape(item['name'])}</figcaption></figure>"
        for item in items
    )
    target.write_text(
        '<!DOCTYPE html><html lang="th"><meta charset="utf-8"><title>V1 photos</title>'
        "<style>body{display:flex;flex-wrap:wrap;gap:12px;font-family:sans-serif}"
        "figure{margin:0;width:160px}</style>"
        "<p style='width:100%'>Check that every photo shows, then Save page as... "
        "Web page, complete.</p>"
        f"{cells}</html>",
        encoding="utf-8",
    )


def lecturers_by_email(api: httpx2.Client) -> dict[str, dict[str, Any]]:
    response = api.get(f"{V3}/lecturers", params={"limit": 200})
    response.raise_for_status()
    return {item["email"].casefold(): item for item in response.json()["items"]}


def upload(api: httpx2.Client, lecturer_id: str, path: Path) -> None:
    content_type = mimetypes.guess_type(path.name)[0] or ""
    data = path.read_bytes()
    if content_type not in TYPES or data[:15].lstrip().startswith(b"<"):
        raise ValueError(f"{path.name} is not a JPEG/PNG/WebP image")
    base = f"{V3}/lecturers/{lecturer_id}/profile-image"
    response = api.post(
        f"{base}/presign", json={"content_type": content_type, "size_bytes": len(data)}
    )
    response.raise_for_status()
    presigned = response.json()
    # S3 itself, not the API: no API headers
    posted = httpx2.post(
        presigned["upload_url"],
        data=presigned["fields"],
        files={"file": (path.name, data, content_type)},
        timeout=60,
    )
    posted.raise_for_status()
    response = api.post(f"{base}/complete", json={"object_key": presigned["object_key"]})
    response.raise_for_status()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument("--page", type=Path, help="Write the HTML page to save the photos from")
    action.add_argument("--images-dir", type=Path, help="Folder with the saved photos")
    parser.add_argument("--base-url", help="Backend, e.g. https://<api> or http://localhost:8000")
    args = parser.parse_args()

    items = photos()
    if args.page:
        write_page(args.page, items)
        print(f"Wrote {args.page} ({len(items)} photos)")
        return
    if not args.base_url:
        parser.error("--base-url is required with --images-dir")

    token = os.environ.get("CS361_ID_TOKEN")
    headers = {"Authorization": f"Bearer {token}"} if token else SCRIPT_HEADERS
    files = {path.name: path for path in args.images_dir.iterdir() if path.is_file()}
    with httpx2.Client(base_url=args.base_url.rstrip("/"), headers=headers, timeout=30) as api:
        by_email = lecturers_by_email(api)
        counts = {"uploaded": 0, "skipped": 0, "missing": 0}
        for item in items:
            lecturer = by_email.get(item["email"].casefold())
            path = files.get(file_name(item["url"]))
            if lecturer is None or path is None:
                what = "no lecturer with this email" if lecturer is None else "photo not in folder"
                print(f"missing   {item['name']}: {what}")
                counts["missing"] += 1
            elif lecturer.get("profile_image_url"):
                counts["skipped"] += 1
            else:
                upload(api, lecturer["lecturer_id"], path)
                print(f"uploaded  {item['name']}")
                counts["uploaded"] += 1
    print(", ".join(f"{count} {name}" for name, count in counts.items()))


if __name__ == "__main__":
    main()
