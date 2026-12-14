"""Lifecycle for local benchmark copies kept for evidence collection.

Call archive_copy while collecting files, before writing revisions.json.
Call finish_archive once the files, index and SHA256SUMS are on disk.
The close callback must finish the storage reservation or raise.
"""
from pathlib import Path
import subprocess


def identity(path):
    stat = path.lstat()
    return {"device": stat.st_dev, "inode": stat.st_ino}


def archive_copy(files, path, sha, status):
    """Add generated bundles to the archive and bind this run to its slots."""
    if (path / ".docs-build-state.json").is_file():
        bundle = path / "docs-src/static/js/experience"
        for source in [bundle / "experience.js", *bundle.glob("lenis-*.js")]:
            if source.is_file() and not source.is_symlink():
                files[source] = Path("generated") / source.name
    return {
        "cwd": str(path), "sha": sha, "status": status,
        "copy": identity(path), "cache": identity(Path(str(path) + ".tmp")),
    }


def finish_archive(folder, names, locations, close):
    """Switch comparison readers to archived evidence before retiring copies."""
    close()
    for name in names:
        if Path(name).name != name or name in ("", ".", ".."):
            raise ValueError("Invalid benchmark name")
        target = locations / (name + ".location.txt")
        if not target.exists():
            with target.open("x") as handle:
                handle.write(str(folder / name) + "\n")
        if target.read_text().strip() != str(folder / name):
            raise ValueError("Archive location changed")
    tool = Path(__file__).with_name("retire-verified-copies.mjs")
    subprocess.run(["node", str(tool), str(folder)], check=True)
