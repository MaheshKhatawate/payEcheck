"""Build the review bundle from an explicit list of source and evidence paths."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
top = [
    ".dockerignore", ".env.example", ".gitignore", ".prettierignore",
    "components.json", "Dockerfile", "README.md", "project.md", "docker-compose.yml",
    "output/pdf/payEcheck-matching-notes.pdf",
    "package.json", "package-lock.json", "tsconfig.json", "vitest.config.ts",
]
directories = ["apps", "packages", "scripts", "tests", "docs"]
for dataset in ["data", "data/seed-137"]:
    directories.extend(f"{dataset}/{part}" for part in ["input", "evaluation", "output"])
paths = [root / filename for filename in top]
for directory in directories:
    paths.extend(path for path in (root / directory).rglob("*") if path.is_file())

with ZipFile(root / "payEcheck_Submission.zip", "w", ZIP_DEFLATED) as archive:
    for path in sorted(set(paths)):
        relative = path.relative_to(root)
        if set(relative.parts) & {"node_modules", "dist", "__pycache__"}:
            continue
        if path.name.startswith(".env") and path.name != ".env.example":
            continue
        if not path.name.startswith(".DS_Store") and not path.name.endswith(".log"):
            archive.write(path, relative)
