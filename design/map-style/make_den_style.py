"""Turn OpenFreeMap's Positron style into den.'s muted style + a preview page.
Run: python -I make_den_style.py <folder containing positron.json>
"""
import copy, json, sys, pathlib

folder = pathlib.Path(sys.argv[1])
src = json.loads((folder / "positron.json").read_text(encoding="utf-8"))

# den. map palette (all derived from den.'s greys)
LAND      = "#F4F5F7"   # pale blocks
LANDUSE   = "#F1F2F4"
BUILDING  = "#EAEBEE"
BUILDING_EDGE = "#E6E7EA"
PARK      = "#E7EEE8"   # barely-there sage
WOOD      = "#E2EAE3"
WATER     = "#DCE4EC"   # barely-there blue-grey
ROAD_MINOR = "#E9EBEE"  # soft grey roads
ROAD_MAJOR = "#E3E5E9"
ROAD_PATH  = "#EDEEF1"
RAIL      = "#E3E5E9"
BOUNDARY  = "#D6D8DC"
LABEL     = "#A3A6AD"   # faint labels
LABEL_STRONG = "#8E9199"
HALO      = LAND

DROP = {  # noise we never want
    "highway-shield-non-us", "highway-shield-us-interstate", "road_shield_us",
    "airport", "railway_transit_dashline", "railway_service_dashline",
    "railway_dashline", "boundary_disputed", "label_country_3", "label_state",
    "waterway_line_label", "highway-name-path",
}

def width(paint, key, factor):
    """Thin a line-width (number or interpolate expression) by factor."""
    w = paint.get(key)
    if isinstance(w, (int, float)):
        paint[key] = round(w * factor, 2)
    elif isinstance(w, list) and w and w[0] == "interpolate":
        out = w[:3]
        for i, v in enumerate(w[3:]):
            out.append(round(v * factor, 2) if i % 2 == 1 else v)
        paint[key] = out

layers = []
for layer in src["layers"]:
    lid = layer["id"]
    if lid in DROP:
        continue
    l = copy.deepcopy(layer)
    p = l.setdefault("paint", {})
    t = l["type"]

    if lid == "background":
        p["background-color"] = LAND
    elif lid == "park":
        p["fill-color"] = PARK
    elif lid == "landcover_wood":
        p["fill-color"] = WOOD
    elif lid in ("water",):
        p["fill-color"] = WATER
    elif lid == "waterway":
        p["line-color"] = WATER
    elif lid == "landuse_residential":
        p["fill-color"] = LANDUSE
    elif lid == "building":
        p["fill-color"] = BUILDING
        p["fill-outline-color"] = BUILDING_EDGE
    elif lid.startswith("landcover_"):
        p["fill-color"] = LAND
    elif lid.startswith("aeroway") or lid.startswith("road_area_pier") or lid == "road_pier":
        key = "fill-color" if t == "fill" else "line-color"
        p[key] = LANDUSE
    elif t == "line" and ("casing" in lid):
        # no outlines on roads: hide casings so roads read as soft single strokes
        p["line-color"] = LAND
        p["line-opacity"] = 0
    elif t == "line" and lid.startswith(("highway_motorway", "tunnel_motorway", "highway_major")):
        p["line-color"] = ROAD_MAJOR
        width(p, "line-width", 0.9)
    elif lid == "highway_minor":
        p["line-color"] = ROAD_MINOR
        p["line-opacity"] = 1
        width(p, "line-width", 0.8)
    elif lid == "highway_path":
        p["line-color"] = ROAD_PATH
        p["line-opacity"] = 1
        width(p, "line-width", 0.5)
    elif lid.startswith("railway"):
        p["line-color"] = RAIL
    elif lid.startswith("boundary"):
        p["line-color"] = BOUNDARY
    elif t == "symbol":
        big = lid.startswith(("label_city", "label_town", "label_country"))
        p["text-color"] = LABEL_STRONG if big else LABEL
        p["text-halo-color"] = HALO
        p["text-halo-width"] = 1.2
        p.pop("text-halo-blur", None)
        lay = l.setdefault("layout", {})
        # smaller, calmer text; italic/bold -> regular so nothing shouts
        if "text-font" in lay:
            lay["text-font"] = ["Noto Sans Regular"]
        if lid.startswith("highway-name"):
            lay["text-size"] = ["interpolate", ["linear"], ["zoom"], 14, 10, 18, 12]
    layers.append(l)

style = {k: v for k, v in src.items() if k != "layers"}
style["name"] = "den. muted"
style["sources"] = {"openmaptiles": src["sources"]["openmaptiles"]}  # drop unused hillshade raster
style["layers"] = layers

(folder / "den-map-style.json").write_text(json.dumps(style, indent=2), encoding="utf-8")

html = (folder / "preview.template.html").read_text(encoding="utf-8")
html = html.replace("/*DEN_STYLE*/null", json.dumps(style)).replace(
    "/*POSITRON_STYLE*/null", json.dumps(src))
(folder / "preview.html").write_text(html, encoding="utf-8")
print("layers kept:", len(layers), "of", len(src["layers"]))
