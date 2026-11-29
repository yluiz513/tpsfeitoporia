from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent
REPO_ROOT = PROJECT_DIR.parent
CHARACTER_DIRS = (
    REPO_ROOT / "Personagens",
    PROJECT_DIR / "assets" / "models" / "characters",
)

# GLB models uploaded to the repository's Personagens/ folder.
CHARACTERS = {
    "Soldado masculino 01": "Military_Male_01.glb",
    "Soldado masculino 03": "Military_Male_03.glb",
    "Soldado masculino 04": "Military_Male_04.glb",
    "Soldada feminina 01": "Military_Female_01.glb",
    "Soldada feminina 02": "Military_Female_02.glb",
    "Policial masculino 02": "Police_Male_02.glb",
    "Policial masculino 07": "Police_Male_07.glb",
    "Segurança feminina 01": "Security_Female_01.glb",
    "Segurança masculino 01": "Security_Male_01.glb",
}

DEFAULT_CHARACTER = "Soldado masculino 03"


def find_character_file(filename):
    for directory in CHARACTER_DIRS:
        path = directory / filename
        if path.is_file():
            return path
    return None


def load_character(loader, parent, name=DEFAULT_CHARACTER):
    """Load a repository GLB character; return None if its asset is missing."""
    filename = CHARACTERS.get(name, CHARACTERS[DEFAULT_CHARACTER])
    path = find_character_file(filename)
    if path is None:
        return None

    model = loader.loadModel(str(path))
    if model.isEmpty():
        return None

    model.reparentTo(parent)
    model.setTwoSided(True)
    model.setShaderAuto()

    bounds = model.getTightBounds()
    if bounds:
        low, high = bounds
        height = max(high.z - low.z, 0.001)
        scale = 1.78 / height
        model.setScale(scale)
        model.setZ(-low.z * scale)
    return model


def available_characters():
    """Return character names whose GLB files are present on disk."""
    return [
        name for name, filename in CHARACTERS.items()
        if find_character_file(filename) is not None
    ]
