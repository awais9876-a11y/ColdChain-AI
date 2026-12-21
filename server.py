"""
ColdChain AI Web Server (Simplified, Python Standard Library Only)

Serves the separate frontend (./frontend) and exposes JSON API endpoints
backed directly by project.py.
"""

import contextlib
import io
import json
import math
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

import project

FRONTEND_DIR = (Path(__file__).resolve().parent / "frontend").resolve()
MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
}


def get_dummy_payload():
    return {
        "depot": "CentralDepot",
        "date": "2026-12-15",
        "depot_coords": [0, 0],
        "vaccines": [
            {"name": "Pfizer", "min_temp": -80, "max_temp": -60, "carrier": "frozen", "stock": 500, "expiry": "2027-03-01"},
            {"name": "Moderna", "min_temp": 2, "max_temp": 8, "carrier": "refrigerated", "stock": 800, "expiry": "2027-02-01"},
        ],
        "clinics": [
            {"name": "ClinicNorth", "x": 2, "y": 6, "vaccine": "Pfizer", "open": "08:30", "close": "11:00", "priority": "high", "demand": 200, "service": 15},
            {"name": "ClinicEast", "x": 8, "y": 2, "vaccine": "Moderna", "open": "09:00", "close": "12:00", "priority": "medium", "demand": 250, "service": 10},
            {"name": "ClinicSouth", "x": 3, "y": -5, "vaccine": "Moderna", "open": "09:30", "close": "13:00", "priority": "low", "demand": 200, "service": 10},
            {"name": "ClinicWest", "x": -6, "y": 4, "vaccine": "Pfizer", "open": "10:00", "close": "13:30", "priority": "high", "demand": 150, "service": 15},
        ],
        "vehicles": [
            {"name": "TruckFrozen1", "capacity": 400, "carrier": "frozen", "departure": "08:00", "temperature": -72, "warming": 0.05, "cooling": 0.02, "opening_rise": 1.0, "hold": 240, "available": True},
            {"name": "TruckFridge1", "capacity": 500, "carrier": "refrigerated", "departure": "08:00", "temperature": 4, "warming": 0.03, "cooling": 0.01, "opening_rise": 0.5, "hold": 240, "available": True},
            {"name": "TruckFridge2", "capacity": 400, "carrier": "refrigerated", "departure": "08:30", "temperature": 4, "warming": 0.03, "cooling": 0.01, "opening_rise": 0.5, "hold": 240, "available": True},
        ],
        "junctions": [{"name": "Hub1", "x": 3, "y": 2}],
        "roads": [
            {"from": "CentralDepot", "to": "Hub1", "time": 10, "distance": 4, "two_way": True, "blocked": False, "traffic": 1.0},
            {"from": "Hub1", "to": "ClinicNorth", "time": 12, "distance": 5, "two_way": True, "blocked": False, "traffic": 1.0},
            {"from": "Hub1", "to": "ClinicEast", "time": 15, "distance": 6, "two_way": True, "blocked": False, "traffic": 1.0},
            {"from": "Hub1", "to": "ClinicSouth", "time": 18, "distance": 7, "two_way": True, "blocked": False, "traffic": 1.0},
            {"from": "CentralDepot", "to": "ClinicWest", "time": 20, "distance": 8, "two_way": True, "blocked": False, "traffic": 1.0},
            {"from": "ClinicNorth", "to": "ClinicWest", "time": 22, "distance": 9, "two_way": True, "blocked": False, "traffic": 1.0},
            {"from": "ClinicEast", "to": "ClinicSouth", "time": 14, "distance": 6, "two_way": True, "blocked": False, "traffic": 1.0},
        ],
    }


def parse_float(value, label):
    if value is None or str(value).strip() == "":
        raise ValueError(f"Please enter a number for {label}.")
    try:
        num = float(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"Invalid number for {label}: '{value}'.") from exc
    if math.isnan(num) or math.isinf(num):
        raise ValueError(f"Invalid number for {label}.")
    return num


def parse_int(value, label):
    num = parse_float(value, label)
    if not num.is_integer():
        raise ValueError(f"{label} must be a whole number.")
    return int(num)


def parse_hhmm(value, label):
    try:
        hour, minute = map(int, str(value).strip().split(":"))
        if 0 <= hour < 24 and 0 <= minute < 60:
            return hour * 60 + minute
    except ValueError:
        pass
    raise ValueError(f"Invalid time for {label}: '{value}' (expected HH:MM).")


def parse_iso_date(value, label):
    try:
        y, m, d = map(int, str(value).strip().split("-"))
        return date(y, m, d)
    except ValueError as exc:
        raise ValueError(f"Invalid date for {label}: '{value}' (expected YYYY-MM-DD).") from exc


def safe_num(value):
    return None if value is None or (isinstance(value, float) and math.isinf(value)) else value


def build_backend_data(payload):
    depot = str(payload.get("depot", "")).strip()
    if not depot:
        raise ValueError("Central depot name is required.")
    plan_date = parse_iso_date(payload.get("date", ""), "delivery date")
    coords = payload.get("depot_coords", [0, 0])
    if len(coords) < 2:
        raise ValueError("Depot X and Y coordinates are required.")

    network = {"coordinates": {}, "roads": {}}
    project.add_location(network, depot, parse_float(coords[0], f"{depot} x-coordinate"), parse_float(coords[1], f"{depot} y-coordinate"))

    vaccines = {}
    for item in payload.get("vaccines", []):
        name = str(item.get("name", "")).strip()
        if not name or name in vaccines:
            raise ValueError(f"Invalid or duplicate vaccine name: '{name}'.")
        min_t = parse_float(item.get("min_temp"), f"{name} min temperature")
        max_t = parse_float(item.get("max_temp"), f"{name} max temperature")
        if max_t < min_t:
            raise ValueError(f"Vaccine '{name}': max temperature must be >= min temperature.")
        carrier = str(item.get("carrier", "")).strip().lower()
        if carrier not in ("refrigerated", "frozen"):
            raise ValueError(f"Vaccine '{name}': carrier must be 'refrigerated' or 'frozen'.")
        stock = parse_int(item.get("stock"), f"{name} stock")
        if stock < 0:
            raise ValueError(f"Vaccine '{name}': stock cannot be negative.")
        vaccines[name] = {"name": name, "min_temp": min_t, "max_temp": max_t, "carrier": carrier, "stock": stock, "expiry": parse_iso_date(item.get("expiry", ""), f"{name} expiry")}
    if not vaccines:
        raise ValueError("At least one vaccine type is required.")

    clinics = {}
    for item in payload.get("clinics", []):
        name = str(item.get("name", "")).strip()
        if not name or name == depot or name in clinics:
            raise ValueError(f"Invalid or duplicate clinic name: '{name}'.")
        vax = str(item.get("vaccine", "")).strip()
        if vax not in vaccines:
            raise ValueError(f"Clinic '{name}': unknown vaccine '{vax}'.")
        open_m = parse_hhmm(item.get("open", ""), f"{name} open")
        close_m = parse_hhmm(item.get("close", ""), f"{name} close")
        if close_m <= open_m:
            raise ValueError(f"Clinic '{name}': closing time must be after opening time.")
        priority = str(item.get("priority", "medium")).strip().lower()
        if priority not in ("high", "medium", "low"):
            raise ValueError(f"Clinic '{name}': priority must be high, medium, or low.")
        demand = parse_int(item.get("demand"), f"{name} demand")
        service = parse_int(item.get("service"), f"{name} service time")
        if demand < 1 or service < 0:
            raise ValueError(f"Clinic '{name}': demand must be >= 1 and service >= 0.")
        project.add_location(network, name, parse_float(item.get("x"), f"{name} x-coordinate"), parse_float(item.get("y"), f"{name} y-coordinate"))
        clinics[name] = {"name": name, "demand": demand, "vaccine": vax, "open": open_m, "close": close_m, "priority": priority, "service": service}
    if not clinics:
        raise ValueError("At least one clinic is required.")

    vehicles, seen_v = [], set()
    for item in payload.get("vehicles", []):
        name = str(item.get("name", "")).strip()
        if not name or name in seen_v:
            raise ValueError(f"Invalid or duplicate vehicle name: '{name}'.")
        seen_v.add(name)
        carrier = str(item.get("carrier", "")).strip().lower()
        if carrier not in ("refrigerated", "frozen"):
            raise ValueError(f"Vehicle '{name}': carrier must be 'refrigerated' or 'frozen'.")
        cap = parse_int(item.get("capacity"), f"{name} capacity")
        hold = parse_int(item.get("hold"), f"{name} safe hold time")
        if cap < 1 or hold < 1:
            raise ValueError(f"Vehicle '{name}': capacity and hold time must be >= 1.")
        vehicles.append({
            "name": name, "capacity": cap, "carrier": carrier,
            "departure": parse_hhmm(item.get("departure", ""), f"{name} departure"),
            "temperature": parse_float(item.get("temperature"), f"{name} start temperature"),
            "warming": max(0.0, parse_float(item.get("warming"), f"{name} warming rate")),
            "cooling": max(0.0, parse_float(item.get("cooling"), f"{name} cooling rate")),
            "opening_rise": max(0.0, parse_float(item.get("opening_rise"), f"{name} box opening rise")),
            "hold": hold, "available": bool(item.get("available", True)),
        })
    if not vehicles:
        raise ValueError("At least one vehicle is required.")

    for item in payload.get("junctions", []):
        name = str(item.get("name", "")).strip()
        if not name or name in network["coordinates"]:
            raise ValueError(f"Invalid or duplicate junction name: '{name}'.")
        project.add_location(network, name, parse_float(item.get("x"), f"{name} x-coordinate"), parse_float(item.get("y"), f"{name} y-coordinate"))

    roads_in = payload.get("roads", [])
    if not roads_in:
        raise ValueError("At least one road is required.")
    for item in roads_in:
        a, b = str(item.get("from", "")).strip(), str(item.get("to", "")).strip()
        if a not in network["coordinates"] or b not in network["coordinates"] or a == b:
            raise ValueError(f"Invalid road endpoints: '{a}' -> '{b}'.")
        t = parse_float(item.get("time"), f"road {a}->{b} travel time")
        d = parse_float(item.get("distance"), f"road {a}->{b} distance")
        if t <= 0 or d <= 0:
            raise ValueError(f"Road '{a} -> {b}' must have positive time and distance.")
        two_way = bool(item.get("two_way", True))
        project.add_road(network, a, b, t, d, two_way)
        blocked = bool(item.get("blocked", False))
        traffic = max(1.0, parse_float(item.get("traffic", 1.0), f"road {a}->{b} traffic"))
        network["roads"][a][b].update(blocked=blocked, traffic=traffic)
        if two_way and a in network["roads"][b]:
            network["roads"][b][a].update(blocked=blocked, traffic=traffic)

    return {"depot": depot, "date": plan_date, "vaccines": vaccines, "clinics": clinics, "vehicles": vehicles, "network": network}


def serialize_search(results):
    return [
        {"algorithm": r["algorithm"], "path": r["path"], "time": safe_num(r["time"]), "distance": safe_num(r["distance"]), "expanded": r["expanded"], "seconds": r["seconds"]}
        for r in results
    ]


def execute_plan(payload, compare_start=None, compare_goal=None):
    data = build_backend_data(payload)
    stock_check = []
    for name, vax in data["vaccines"].items():
        req = sum(c["demand"] for c in data["clinics"].values() if c["vaccine"] == name)
        stock_check.append({"vaccine": name, "required": req, "stock": vax["stock"]})
        if req > vax["stock"]:
            raise ValueError(f"Insufficient stock for {name}: {req} requested, {vax['stock']} in stock.")

    with contextlib.redirect_stdout(io.StringIO()):
        plan = project.plan_deliveries(data)
    if plan is None:
        raise ValueError("CSP could not find a valid vehicle assignment. Check availability, capacities, and carrier types.")

    assignments = [
        {"vehicle": v["name"], "carrier": v["carrier"], "available": v["available"], "capacity": v["capacity"],
         "clinics": [n for n, v_idx in plan["assignments"].items() if v_idx == i]}
        for i, v in enumerate(data["vehicles"])
    ]

    routes_out, findings = [], list(plan["findings"])
    for idx, info in plan["routes"].items():
        v, res = data["vehicles"][idx], info["result"]
        for w in res.get("warnings", []):
            tagged = f"{v['name']}: {w}"
            if tagged not in findings and w not in findings:
                findings.append(tagged)

        records_out = []
        for rec in res["records"]:
            clinic = data["clinics"][rec["clinic"]]
            vax = data["vaccines"][clinic["vaccine"]]
            records_out.append({
                "clinic": rec["clinic"], "vaccine": clinic["vaccine"],
                "min_temp": vax["min_temp"], "max_temp": vax["max_temp"],
                "path": rec["path"], "travel": rec["travel"], "distance": rec["distance"],
                "arrival": project.show_time(rec["arrival"]), "start": project.show_time(rec["start"]),
                "finish": project.show_time(rec["finish"]), "waiting": rec["waiting"],
                "lateness": rec["lateness"], "temperature_before": rec["temperature_before"],
                "temperature_after": rec["temperature_after"], "exposure": rec["exposure"],
                "warnings": rec["warnings"],
            })

        routes_out.append({
            "vehicle": v["name"], "carrier": v["carrier"], "start_temp": v["temperature"],
            "departure": project.show_time(v["departure"]), "hold": v["hold"],
            "route": info["route"], "full_path": res["path"], "feasible": res["feasible"],
            "ga_cost": safe_num(info["ga_cost"]), "hc_cost": safe_num(info["hc_cost"]),
            "ga_time": info["ga_time"], "hc_time": info["hc_time"],
            "return_time": project.show_time(res.get("return_time")), "records": records_out,
        })

    locs = list(data["network"]["coordinates"])
    start = compare_start if compare_start in data["network"]["coordinates"] else data["depot"]
    goal = compare_goal if compare_goal in data["network"]["coordinates"] else next((n for n in data["clinics"] if n != start), locs[-1])
    search_cmp = serialize_search(project.compare_search_algorithms(data["network"], start, goal))

    m = plan["metrics"]
    safe_metrics = {
        k: (safe_num(val) or 0) if k in ("total_distance", "total_travel", "total_wait", "total_duration", "total_lateness", "exposure_minutes") else val
        for k, val in m.items()
    }

    return {
        "ok": True,
        "stock_check": stock_check,
        "search_comparison": search_cmp,
        "plan": {
            "csp": plan["csp"], "ga_seconds": plan["ga_seconds"], "hc_seconds": plan["hc_seconds"],
            "assignments_by_vehicle": assignments, "routes": routes_out, "findings": findings, "metrics": safe_metrics,
        },
        "_raw_data": data,
        "_raw_plan": plan,
    }


def apply_disruption_to_payload(payload, disruption):
    updated = json.loads(json.dumps(payload))
    dtype = disruption.get("type")

    if dtype in ("road_closure", "traffic"):
        a, b = str(disruption.get("from", "")).strip(), str(disruption.get("to", "")).strip()
        factor = parse_float(disruption.get("factor", 1.5), "traffic multiplier") if dtype == "traffic" else None
        if factor is not None and factor < 1.0:
            raise ValueError("Traffic multiplier must be >= 1.0.")
        matched = False
        for road in updated.get("roads", []):
            if (road["from"] == a and road["to"] == b) or (road.get("two_way", True) and road["from"] == b and road["to"] == a):
                if dtype == "road_closure":
                    road["blocked"] = True
                else:
                    road["traffic"] = factor
                matched = True
        if not matched:
            raise ValueError(f"Road '{a} - {b}' does not exist.")
        msg = f"Road closed: {a} - {b}" if dtype == "road_closure" else f"Traffic {factor:.1f}x applied on {a} - {b}"
        return updated, msg

    if dtype == "breakdown":
        idx = parse_int(disruption.get("vehicle_index", -1), "vehicle index")
        vehicles = updated.get("vehicles", [])
        if idx < 0 or idx >= len(vehicles):
            raise ValueError("Invalid vehicle selection for breakdown.")
        vehicles[idx]["available"] = False
        return updated, f"Vehicle breakdown: {vehicles[idx]['name']} marked unavailable"

    raise ValueError(f"Unknown disruption type: '{dtype}'.")


def format_report_text(data, plan):
    lines = ["COLDCHAIN AI - DELIVERY PLAN REPORT", "=" * 45, f"Depot: {data['depot']}", f"Delivery date: {data['date']}\n", "VEHICLE ASSIGNMENTS"]
    for i, v in enumerate(data["vehicles"]):
        assigned = [n for n, v_idx in plan["assignments"].items() if v_idx == i]
        lines.append(f"{v['name']}: {', '.join(assigned) or 'None'}")
    lines.append("\nROUTES AND SCHEDULES")
    for i, info in plan["routes"].items():
        lines.append(f"\n{data['vehicles'][i]['name']}: {' -> '.join(info['route'])}")
        for r in info["result"]["records"]:
            lines.append(f"{r['clinic']}: arrival {project.show_time(r['arrival'])}, finish {project.show_time(r['finish'])}, temperature {r['temperature_after']:.1f} C")
    lines.append("\nPERFORMANCE")
    lines.extend(f"{k}: {v}" for k, v in plan["metrics"].items())
    lines.append("\nEXPERT SYSTEM FINDINGS")
    lines.extend([f"- {f}" for f in plan["findings"]] if plan["findings"] else ["No rule-based warnings."])
    lines.append("\nNote: Temperature figures are illustrative simulation outputs, not validated vaccine stability measurements.")
    return "\n".join(lines) + "\n"


class ColdChainHandler(BaseHTTPRequestHandler):
    def send_json(self, payload, status=200):
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/dummy-data":
            self.send_json({"ok": True, "data": get_dummy_payload()})
            return
        rel = "index.html" if path == "/" else path.lstrip("/")
        target = (FRONTEND_DIR / rel).resolve()
        if not target.is_relative_to(FRONTEND_DIR) or not target.is_file():
            self.send_error(404, "File not found")
            return
        data = target.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", MIME_TYPES.get(target.suffix.lower(), "application/octet-stream"))
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        path = urlparse(self.path).path
        try:
            length = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(length).decode("utf-8")) if length > 0 else {}

            if path == "/api/plan":
                res = execute_plan(body.get("payload", {}), body.get("compare_start"), body.get("compare_goal"))
                res.pop("_raw_data", None); res.pop("_raw_plan", None)
                self.send_json(res)
            elif path == "/api/replan":
                updated, msg = apply_disruption_to_payload(body.get("payload", {}), body.get("disruption", {}))
                res = execute_plan(updated, body.get("compare_start"), body.get("compare_goal"))
                res.pop("_raw_data", None); res.pop("_raw_plan", None)
                res.update(updated_payload=updated, disruption_message=msg)
                self.send_json(res)
            elif path == "/api/compare-search":
                data = build_backend_data(body.get("payload", {}))
                start, goal = body.get("start"), body.get("goal")
                if start not in data["network"]["coordinates"] or goal not in data["network"]["coordinates"]:
                    raise ValueError("Select valid start and goal locations.")
                self.send_json({"ok": True, "results": serialize_search(project.compare_search_algorithms(data["network"], start, goal))})
            elif path == "/api/report":
                res = execute_plan(body.get("payload", {}))
                self.send_json({"ok": True, "report": format_report_text(res["_raw_data"], res["_raw_plan"])})
            else:
                self.send_json({"ok": False, "error": "Unknown endpoint"}, status=404)
        except ValueError as err:
            self.send_json({"ok": False, "error": str(err)}, status=400)
        except (KeyError, TypeError, json.JSONDecodeError) as err:
            self.send_json({"ok": False, "error": f"Invalid request: {err}"}, status=400)
        except Exception as err:
            self.send_json({"ok": False, "error": f"Server error: {err}"}, status=500)


def run_server(host="127.0.0.1", port=8000):
    server = ThreadingHTTPServer((host, port), ColdChainHandler)
    print(f"ColdChain AI running at http://{host}:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    run_server()
