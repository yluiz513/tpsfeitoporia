from pathlib import Path

PROJECT_DIR = Path(__file__).resolve().parent
REPO_ROOT = PROJECT_DIR.parent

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


def _candidate_directories():
    seen = set()
    roots = [REPO_ROOT, PROJECT_DIR, Path.cwd()]
    roots.extend(Path.cwd().parents)
    roots.extend(PROJECT_DIR.parents)
    for root in roots:
        for folder in (root / "Personagens", root / "personagens"):
            key = str(folder.resolve())
            if key not in seen:
                seen.add(key)
                yield folder


def find_character_file(filename):
    for directory in _candidate_directories():
        path = directory / filename
        if path.is_file():
            return path
    return None


def load_character(loader, parent, name=DEFAULT_CHARACTER):
    """Load a GLB character, normalize its height and keep useful diagnostics."""
    filename = CHARACTERS.get(name, CHARACTERS[DEFAULT_CHARACTER])
    path = find_character_file(filename)
    if path is None:
        searched = "\n".join(str(folder / filename) for folder in _candidate_directories())
        print("[CHARACTER] Arquivo não encontrado:", filename)
        print("[CHARACTER] Pastas verificadas:\n" + searched)
        return None

    try:
        model = loader.loadModel(str(path))
        if model is None or model.isEmpty():
            print("[CHARACTER] Panda3D retornou modelo vazio:", path)
            return None

        model.reparentTo(parent)
        model.setTwoSided(True)
        model.setShaderAuto()

        bounds = model.getTightBounds()
        if not bounds:
            print("[CHARACTER] Modelo sem limites geométricos:", path)
            model.removeNode()
            return None

        low, high = bounds
        height = high.z - low.z
        if height < 0.05:
            # Some exports arrive with a different up-axis; use the tallest axis.
            dims = high - low
            height = max(dims.x, dims.y, dims.z)
        if height < 0.05:
            print("[CHARACTER] Altura inválida no GLB:", path)
            model.removeNode()
            return None

        scale = 1.78 / height
        model.setScale(scale)
        model.setZ(-low.z * scale)
        print(f"[CHARACTER] Carregado: {path} | altura original: {height:.3f}")
        return model
    except Exception as exc:
        print(f"[CHARACTER] Falha ao carregar {path}: {exc!r}")
        return None


def available_characters():
    return [
        name for name, filename in CHARACTERS.items()
        if find_character_file(filename) is not None
    ]
