"""Real 3D weapon assets for Operation Neon Reborn.

GLB files live in the repository-level Armas/ folder. The loader uses
panda3d-gltf; imported meshes are normalized to a consistent display size.
"""
from pathlib import Path

from panda3d.core import Vec3


PROJECT_DIR = Path(__file__).resolve().parent
REPO_ROOT = PROJECT_DIR.parent
MODEL_DIRS = (
    REPO_ROOT / "Armas",
    PROJECT_DIR / "assets" / "models" / "weapons",
)

WEAPONS = {
    "Breaker": {
        "class": "Sniper de longo alcance",
        "range": "Longa",
        "magazine": "A definir",
        "model": "Breaker.glb",
    },
    "Kai-9": {
        "class": "Submetralhadora de rush",
        "range": "Curta",
        "magazine": "A definir",
        "model": "Kai-9.glb",
    },
    "MX15": {
        "class": "Submetralhadora compacta",
        "range": "Curta",
        "magazine": "A definir",
        "model": "MX15.glb",
    },
    "Revolver": {
        "class": "Pistola",
        "range": "Curta",
        "magazine": "A definir",
        "model": "Revolver.glb",
    },
    "V12": {
        "class": "Escopeta calibre 12",
        "range": "Curta",
        "magazine": "A definir",
        "model": "V12.glb",
    },
    "Viper-9": {
        "class": "Submetralhadora evolutiva",
        "range": "Curta/média",
        "magazine": "A definir",
        "model": "Viper.glb",
    },
    "XR-16": {
        "class": "Rifle de assalto",
        "range": "Média",
        "magazine": "A definir",
        "model": "XR-16.glb",
    },
    "Arma misteriosa": {
        "class": "Modelo ainda não identificado",
        "range": "A definir",
        "magazine": "A definir",
        "model": "Alguma arma ai.glb",
    },
}


def find_model_file(filename):
    for folder in MODEL_DIRS:
        candidate = folder / filename
        if candidate.is_file():
            return candidate
    searched = "\n".join(str(folder / filename) for folder in MODEL_DIRS)
    raise FileNotFoundError(
        f"Modelo {filename!r} não encontrado. Caminhos verificados:\n{searched}"
    )


def _normalize_model(model, target_length=2.25):
    """Center and scale a loaded model while preserving its proportions."""
    bounds = model.getTightBounds()
    if not bounds:
        return

    low, high = bounds
    dimensions = high - low
    longest_axis = max(range(3), key=lambda axis: dimensions[axis])

    # Most weapon assets are authored lying along X or Z; turn their
    # longest dimension into Panda3D's forward Y axis for a neat display.
    if longest_axis == 0:
        model.setH(-90)
    elif longest_axis == 2:
        model.setP(90)

    bounds = model.getTightBounds()
    if not bounds:
        return
    low, high = bounds
    dimensions = high - low
    longest = max(dimensions.x, dimensions.y, dimensions.z)
    if longest <= 0:
        return

    factor = target_length / longest
    center = (low + high) * 0.5
    model.setScale(factor)
    model.setPos(-center * factor)


def build_weapon(loader, parent, weapon_name):
    """Load a real GLB weapon and return its scene-graph root."""
    if weapon_name not in WEAPONS:
        raise KeyError("Arma desconhecida: " + weapon_name)

    data = WEAPONS[weapon_name]
    model_path = find_model_file(data["model"])
    root = parent.attachNewNode(
        "weapon-" + weapon_name.lower().replace(" ", "_").replace("-", "_")
    )

    model = loader.loadModel(str(model_path))
    if model.isEmpty():
        root.removeNode()
        raise RuntimeError(f"Panda3D não conseguiu carregar: {model_path}")

    model.reparentTo(root)
    _normalize_model(model)
    root.setTwoSided(True)
    root.setShaderAuto()
    return root


def weapon_summary(weapon_name):
    data = WEAPONS[weapon_name]
    return (
        f'{weapon_name} | {data["class"]} | '
        f'Alcance: {data["range"]} | Pente: {data["magazine"]}'
    )
