from pathlib import Path

from panda3d.core import NodePath

PROJECT_DIR = Path(__file__).resolve().parent
CHARACTER_DIR = PROJECT_DIR / "assets" / "models" / "characters"

CHARACTERS = {
    "Infantaria": "infantry-soldier.glb",
    "Inverno": "winter-soldier.glb",
    "Deserto": "desert-soldier.glb",
    "Médica de combate": "combat-medic.glb",
    "Tripulação blindada": "tank-crewman.glb",
    "Piloto": "military-pilot.glb",
    "Operador de rádio": "radio-operator.glb",
    "Oficial": "field-officer.glb",
    "Paraquedista": "paratrooper.glb",
    "Batedora da selva": "jungle-scout.glb",
    "Marinheiro": "navy-sailor.glb",
    "Engenheira de combate": "combat-engineer.glb",
}

def load_character(loader, parent, name="Infantaria"):
    """Load a downloaded GLB soldier; return None when assets are not installed."""
    filename = CHARACTERS.get(name, CHARACTERS["Infantaria"])
    path = CHARACTER_DIR / filename
    if not path.is_file():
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
        model.setScale(1.78 / height)
        model.setZ(-low.z * model.getScale().z)
    return model
