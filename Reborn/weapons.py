"""Procedural low-poly weapon models for Operation Neon Reborn.

All meshes are assembled from simple Panda3D box primitives so the project
has no external model dependency in this first pass. No particles or VFX.
"""
from panda3d.core import Vec4


WEAPONS = {
    "Viper-9": {
        "class": "SMG evolutiva",
        "magazine": None,
        "range": "Média/curta",
        "notes": "Submetralhadora compacta; evolução visual planejada.",
        "parts": [
            # receiver, barrel, muzzle, stock, grip, magazine, top rail, optic
            ("receiver", (0, 0, 0), (.18, .42, .16), (.16, .19, .22, 1)),
            ("handguard", (0, .48, 0), (.14, .34, .12), (.12, .15, .18, 1)),
            ("barrel", (0, .84, 0), (.055, .28, .055), (.28, .30, .32, 1)),
            ("muzzle", (0, 1.13, 0), (.085, .09, .08), (.07, .08, .09, 1)),
            ("stock", (0, -.48, .015), (.16, .22, .13), (.09, .11, .14, 1)),
            ("grip", (0, -.12, -.23), (.095, .12, .22), (.07, .08, .10, 1)),
            ("mag", (0, .08, -.28), (.12, .16, .27), (.10, .12, .15, 1)),
            ("rail", (0, .10, .17), (.10, .48, .035), (.32, .35, .38, 1)),
            ("sight", (0, .18, .25), (.07, .12, .08), (.05, .06, .07, 1)),
            ("side_panel", (.185, .02, .02), (.025, .25, .085), (.62, .12, .10, 1)),
        ],
    },
    "XR-16": {
        "class": "Rifle de assalto",
        "magazine": None,
        "range": "Média",
        "notes": "Rifle versátil com guarda-mão longo e coronha ajustável.",
        "parts": [
            ("receiver", (0, 0, 0), (.19, .48, .17), (.18, .20, .21, 1)),
            ("handguard", (0, .55, 0), (.16, .48, .14), (.12, .14, .16, 1)),
            ("barrel", (0, 1.02, 0), (.06, .34, .06), (.30, .31, .32, 1)),
            ("muzzle", (0, 1.36, 0), (.09, .10, .085), (.07, .08, .09, 1)),
            ("stock", (0, -.62, .02), (.18, .34, .16), (.10, .12, .14, 1)),
            ("grip", (0, -.12, -.25), (.10, .13, .23), (.07, .08, .09, 1)),
            ("mag", (0, .03, -.32), (.13, .17, .32), (.08, .10, .12, 1)),
            ("rail", (0, .12, .19), (.10, .72, .035), (.34, .36, .38, 1)),
            ("optic", (0, .20, .29), (.12, .17, .10), (.08, .12, .13, 1)),
            ("foregrip", (0, .60, -.20), (.09, .10, .18), (.08, .09, .10, 1)),
        ],
    },
    "Breaker": {
        "class": "Sniper de longo alcance",
        "magazine": None,
        "range": "Longa",
        "notes": "Sniper comprida, cano pesado, luneta e bipé dobrável.",
        "parts": [
            ("receiver", (0, 0, 0), (.20, .55, .18), (.12, .15, .19, 1)),
            ("barrel", (0, .92, .02), (.07, .78, .07), (.29, .31, .34, 1)),
            ("muzzle", (0, 1.70, .02), (.12, .16, .11), (.07, .08, .09, 1)),
            ("stock", (0, -.76, .02), (.19, .48, .17), (.13, .15, .17, 1)),
            ("cheek", (0, -.48, .20), (.16, .28, .07), (.20, .22, .24, 1)),
            ("grip", (0, -.08, -.28), (.10, .14, .25), (.07, .08, .09, 1)),
            ("mag", (0, .18, -.27), (.13, .17, .25), (.09, .11, .13, 1)),
            ("scope_tube", (0, .03, .32), (.09, .42, .09), (.06, .07, .08, 1)),
            ("scope_front", (0, .43, .32), (.14, .08, .14), (.18, .22, .24, 1)),
            ("scope_rear", (0, -.37, .32), (.12, .08, .12), (.18, .22, .24, 1)),
            ("bipod_left", (-.12, .66, -.27), (.035, .08, .30), (.07, .08, .09, 1)),
            ("bipod_right", (.12, .66, -.27), (.035, .08, .30), (.07, .08, .09, 1)),
        ],
    },
    "Mamute": {
        "class": "Metralhadora pesada",
        "magazine": 60,
        "range": "Média",
        "notes": "Carregador de 60 munições; quebra gelo em 10 segundos.",
        "parts": [
            ("receiver", (0, 0, 0), (.23, .55, .20), (.16, .17, .18, 1)),
            ("handguard", (0, .57, 0), (.20, .48, .18), (.11, .13, .15, 1)),
            ("barrel", (0, 1.02, .02), (.075, .40, .075), (.29, .30, .31, 1)),
            ("muzzle", (0, 1.42, .02), (.12, .12, .11), (.07, .08, .09, 1)),
            ("stock", (0, -.68, .02), (.22, .38, .18), (.10, .12, .13, 1)),
            ("grip", (0, -.16, -.28), (.11, .14, .25), (.07, .08, .09, 1)),
            ("drum", (0, .05, -.37), (.24, .28, .24), (.08, .10, .12, 1)),
            ("top_rail", (0, .04, .23), (.13, .62, .04), (.32, .34, .36, 1)),
            ("carry_handle", (0, -.03, .34), (.09, .28, .06), (.08, .09, .10, 1)),
            ("side_plate", (.235, .02, .02), (.025, .34, .13), (.42, .36, .29, 1)),
        ],
    },
}


def build_weapon(loader, parent, weapon_name):
    """Build and return one weapon NodePath, oriented along local +Y."""
    if weapon_name not in WEAPONS:
        raise KeyError("Arma desconhecida: " + weapon_name)
    root = parent.attachNewNode("weapon-" + weapon_name.lower().replace("-", "_"))
    for part_name, pos, scale, color in WEAPONS[weapon_name]["parts"]:
        mesh = loader.loadModel("models/box")
        mesh.setName(part_name)
        mesh.reparentTo(root)
        mesh.setPos(*pos)
        mesh.setScale(*scale)
        mesh.setColor(Vec4(*color))
        mesh.setTag("weapon_part", part_name)
    return root


def weapon_summary(weapon_name):
    data = WEAPONS[weapon_name]
    ammo = "60" if data["magazine"] == 60 else "A definir"
    return f'{weapon_name} | {data["class"]} | Alcance: {data["range"]} | Pente: {ammo}'
