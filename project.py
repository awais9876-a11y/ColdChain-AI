
import heapq
import math
import random
import time
from datetime import date



def ask_text(message):
    while True:
        value = input(message).strip()
        if value:
            return value
        print("This field cannot be empty.")


def ask_number(message, minimum=None):
    while True:
        try:
            value = float(input(message))
            if minimum is None or value >= minimum:
                return value
        except ValueError:
            pass
        print("Please enter a valid number.")


def ask_integer(message, minimum=0):
    while True:
        value = ask_number(message, minimum)
        if value.is_integer():
            return int(value)
        print("Please enter a whole number.")


def ask_yes_no(message, default="y"):
    while True:
        answer = (input(message).strip().lower() or default)
        if answer in ("y", "yes"):
            return True
        if answer in ("n", "no"):
            return False
        print("Enter y or n.")


def ask_time(message):
    while True:
        try:
            hour, minute = map(int, input(message).strip().split(":"))
            if 0 <= hour < 24 and 0 <= minute < 60:
                return hour * 60 + minute
        except ValueError:
            pass
        print("Use 24-hour format, for example 09:30.")


def ask_date(message):
    while True:
        try:
            year, month, day = map(int, input(message).strip().split("-"))
            return date(year, month, day)
        except ValueError:
            print("Use YYYY-MM-DD format, for example 2027-01-15.")


def show_time(minutes):
    if minutes is None or math.isinf(minutes):
        return "--:--"
    total = int(round(minutes))
    return f"{total // 60:02d}:{total % 60:02d}"




def add_location(network, name, x, y):
    network["coordinates"][name] = (x, y)
    network["roads"][name] = {}


def add_road(network, first, second, travel_time, distance, two_way=True):
    network["roads"][first][second] = {
        "time": travel_time,
        "distance": distance,
        "blocked": False,
        "traffic": 1.0,
    }
    if two_way:
        network["roads"][second][first] = {
            "time": travel_time,
            "distance": distance,
            "blocked": False,
            "traffic": 1.0,
        }


def collect_data():
    print("\n========== COLDCHAIN AI: DELIVERY SETUP ==========")
    depot = ask_text("Central depot name: ")
    plan_date = ask_date("Delivery date (YYYY-MM-DD): ")
    network = {"coordinates": {}, "roads": {}}

    print("\nEnter map coordinates (consistent scale, e.g., km).")
    add_location(network, depot, ask_number(f"{depot} x-coordinate: "), ask_number(f"{depot} y-coordinate: "))

    vaccines = {}
    for i in range(ask_integer("\nNumber of vaccine types: ", 1)):
        print(f"\nVaccine {i + 1}")
        name = ask_text("Vaccine name: ")
        while name in vaccines:
            print("That vaccine name is already registered.")
            name = ask_text("Enter a different vaccine name: ")
        min_t = ask_number("Minimum permitted temperature (C): ")
        max_t = ask_number("Maximum permitted temperature (C): ")
        while max_t < min_t:
            print("Maximum temperature must be >= minimum temperature.")
            max_t = ask_number("Maximum permitted temperature (C): ")
        carrier = ask_text("Required carrier (refrigerated/frozen): ").lower()
        while carrier not in ("refrigerated", "frozen"):
            carrier = ask_text("Enter refrigerated or frozen: ").lower()
        vaccines[name] = {
            "name": name,
            "min_temp": min_t,
            "max_temp": max_t,
            "carrier": carrier,
            "stock": ask_integer("Available stock (doses): ", 0),
            "expiry": ask_date("Expiry date (YYYY-MM-DD): "),
        }

    clinics = {}
    for i in range(ask_integer("\nNumber of clinics: ", 1)):
        print(f"\nClinic {i + 1}")
        name = ask_text("Clinic name: ")
        while name == depot or name in clinics:
            print("This name is already in use.")
            name = ask_text("Enter a different clinic name: ")
        add_location(network, name, ask_number(f"{name} x-coordinate: "), ask_number(f"{name} y-coordinate: "))
        print("Registered vaccines:", ", ".join(vaccines))
        vax = ask_text("Vaccine required: ")
        while vax not in vaccines:
            vax = ask_text("Choose a registered vaccine: ")
        opening = ask_time("Clinic delivery window opens (HH:MM): ")
        closing = ask_time("Clinic delivery window closes (HH:MM): ")
        while closing <= opening:
            print("Closing time must be later than opening time.")
            closing = ask_time("Clinic delivery window closes (HH:MM): ")
        priority = ask_text("Priority (high/medium/low): ").lower()
        while priority not in ("high", "medium", "low"):
            priority = ask_text("Enter high, medium or low: ").lower()
        clinics[name] = {
            "name": name,
            "demand": ask_integer("Vaccine doses required: ", 1),
            "vaccine": vax,
            "open": opening,
            "close": closing,
            "priority": priority,
            "service": ask_integer("Unloading/service time (minutes): ", 0),
        }

    vehicles = []
    for i in range(ask_integer("\nNumber of delivery vehicles: ", 1)):
        print(f"\nVehicle {i + 1}")
        name = ask_text("Vehicle name/ID: ")
        while any(v["name"] == name for v in vehicles):
            print("That vehicle name/ID is already registered.")
            name = ask_text("Enter a different vehicle name/ID: ")
        capacity = ask_integer("Dose capacity: ", 1)
        carrier = ask_text("Carrier type (refrigerated/frozen): ").lower()
        while carrier not in ("refrigerated", "frozen"):
            carrier = ask_text("Enter refrigerated or frozen: ").lower()
        vehicles.append({
            "name": name,
            "capacity": capacity,
            "carrier": carrier,
            "departure": ask_time("Earliest departure time (HH:MM): "),
            "temperature": ask_number("Starting carrier temperature (C): "),
            "warming": ask_number("Illustrative warming rate (C per minute): ", 0),
            "cooling": ask_number("Illustrative cooling rate (C per minute): ", 0),
            "opening_rise": ask_number("Temperature rise per box opening (C): ", 0),
            "hold": ask_integer("Configured safe transport duration (minutes): ", 1),
            "available": True,
        })

    for i in range(ask_integer("\nNumber of extra road junctions (0 if none): ", 0)):
        name = ask_text(f"Junction {i + 1} name: ")
        while name in network["coordinates"]:
            name = ask_text("Name already in use. Enter another: ")
        add_location(network, name, ask_number(f"{name} x-coordinate: "), ask_number(f"{name} y-coordinate: "))

    print("\nLocations:", ", ".join(network["coordinates"]))
    for i in range(ask_integer("Number of roads: ", 1)):
        print(f"\nRoad {i + 1}")
        while True:
            first = ask_text("From location: ")
            second = ask_text("To location: ")
            if first in network["coordinates"] and second in network["coordinates"] and first != second:
                break
            print("Enter two different registered locations.")
        travel = ask_number("Normal travel time (minutes): ", 0.01)
        distance = ask_number("Road distance (km): ", 0.01)
        two_way = ask_yes_no("Is this a two-way road? (y/n): ")
        if second in network["roads"][first]:
            print("Note: Existing road between these locations will be updated.")
        add_road(network, first, second, travel, distance, two_way)

    return {
        "depot": depot,
        "date": plan_date,
        "vaccines": vaccines,
        "clinics": clinics,
        "vehicles": vehicles,
        "network": network,
    }




def road_cost(network, first, second):
    road = network["roads"][first][second]
    return road["time"] * road["traffic"], road["distance"]


def path_distance(network, path):
    return sum(network["roads"][path[i]][path[i + 1]]["distance"] for i in range(len(path) - 1))


def make_search_result(name, path, network, expanded, started):
    elapsed = time.perf_counter() - started
    if path is None:
        return {"algorithm": name, "path": None, "time": math.inf, "distance": math.inf, "expanded": expanded, "seconds": elapsed}
    total_time = sum(road_cost(network, path[i], path[i + 1])[0] for i in range(len(path) - 1))
    return {"algorithm": name, "path": path, "time": total_time, "distance": path_distance(network, path), "expanded": expanded, "seconds": elapsed}


def bfs(network, start, goal):
    started = time.perf_counter()
    queue = [[start]]
    visited =  {start}
    expanded= 0
    while queue:
        path = queue.pop(0)
        node = path[-1]
        expanded += 1
        if node == goal:
            return make_search_result("BFS", path, network, expanded, started)
        for nxt in sorted(network["roads"][node]):
            if not network["roads"][node][nxt]["blocked"] and nxt not in visited:
                visited.add(nxt)
                queue.append(path + [nxt])
    return make_search_result("BFS", None, network, expanded, started)


def dfs(network, start, goal):
    started = time.perf_counter()
    stack, visited, expanded = [[start]], set(), 0
    while stack:
        path = stack.pop()
        node = path[-1]
        if node in visited:
            continue
        visited.add(node)
        expanded += 1
        if node == goal:
            return make_search_result("DFS", path, network, expanded, started)
        for nxt in sorted(network["roads"][node], reverse=True):
            if not network["roads"][node][nxt]["blocked"] and nxt not in visited:
                stack.append(path + [nxt])
    return make_search_result("DFS", None, network, expanded, started)


def depth_limited_search(network, start, goal, limit):
    stack, expanded = [(start, [start])], 0
    while stack:
        node, path = stack.pop()
        expanded += 1
        if node == goal:
            return path, expanded
        if len(path) - 1 == limit:
            continue
        for nxt in sorted(network["roads"][node], reverse=True):
            if not network["roads"][node][nxt]["blocked"] and nxt not in path:
                stack.append((nxt, path + [nxt]))
    return None, expanded


def ids(network, start, goal):
    started = time.perf_counter()
    total_expanded = 0
    for limit in range(len(network["roads"])):
        path, expanded = depth_limited_search(network, start, goal, limit)
        total_expanded += expanded
        if path is not None:
            return make_search_result("IDS", path, network, total_expanded, started)
    return make_search_result("IDS", None, network, total_expanded, started)


def max_road_speed(network):
    top = 0
    for roads in network["roads"].values():
        for road in roads.values():
            if not road["blocked"]:
                top = max(top, road["distance"] / (road["time"] * road["traffic"]))
    return top


def heuristic(network, location, goal, max_speed=None):
    speed = max_road_speed(network) if max_speed is None else max_speed
    if speed <= 0:
        return 0
    x1, y1 = network["coordinates"][location]
    x2, y2 = network["coordinates"][goal]
    return math.hypot(x1 - x2, y1 - y2) / speed


def _weighted_search(name, network, start, goal, use_heuristic=False):
    started = time.perf_counter()
    top_speed = max_road_speed(network) if use_heuristic else 0
    start_h = heuristic(network, start, goal, top_speed) if use_heuristic else 0
    queue, best, expanded = [(start_h, 0, start, [start])], {}, 0

    while queue:
        _, cost, node, path = heapq.heappop(queue)
        if node in best and best[node] <= cost:
            continue
        best[node] = cost
        expanded += 1
        if node == goal:
            return make_search_result(name, path, network, expanded, started)
        for nxt in sorted(network["roads"][node]):
            road = network["roads"][node][nxt]
            if road["blocked"]:
                continue
            new_cost = cost + road["time"] * road["traffic"]
            est = new_cost + (heuristic(network, nxt, goal, top_speed) if use_heuristic else 0)
            heapq.heappush(queue, (est, new_cost, nxt, path + [nxt]))
    return make_search_result(name, None, network, expanded, started)


def ucs(network, start, goal):
    return _weighted_search("UCS", network, start, goal, use_heuristic=False)


def astar(network, start, goal):
    return _weighted_search("A*", network, start, goal, use_heuristic=True)


def compare_search_algorithms(network, start, goal):
    return [fn(network, start, goal) for fn in (bfs, dfs, ids, ucs, astar)]


# ============================================================
# 4. CSP VEHICLE ASSIGNMENT (BACKTRACKING + MRV + FORWARD CHECK)
# ============================================================

def assign_vehicles(data):
    clinics = list(data["clinics"].values())
    vehicles = data["vehicles"]
    assignments = {}
    loads = [0] * len(vehicles)
    attempts = [0]

    def possible_vehicles(clinic):
        carrier = data["vaccines"][clinic["vaccine"]]["carrier"]
        return [
            i for i, v in enumerate(vehicles)
            if v["available"] and v["carrier"] == carrier and loads[i] + clinic["demand"] <= v["capacity"]
        ]

    def backtrack(remaining):
        if not remaining:
            return True
        domains = sorted(
            ((c, possible_vehicles(c)) for c in remaining),
            key=lambda item: (len(item[1]), -item[0]["demand"]),
        )
        clinic, choices = domains[0]
        if not choices:
            return False
        rest = [c for c in remaining if c != clinic]
        for idx in choices:
            attempts[0] += 1
            assignments[clinic["name"]] = idx
            loads[idx] += clinic["demand"]
            if all(possible_vehicles(other) for other in rest) and backtrack(rest):
                return True
            loads[idx] -= clinic["demand"]
            del assignments[clinic["name"]]
        return False

    started = time.perf_counter()
    success = backtrack(clinics)
    stats = {"attempts": attempts[0], "seconds": time.perf_counter() - started}
    return (assignments, stats) if success else (None, stats)


# ============================================================
# 5. ROUTE EVALUATION, SCHEDULING, AND TEMPERATURE MODEL
# ============================================================

def shortest_leg(network, start, goal):
    return astar(network, start, goal)


def get_leg(network, start, goal, algorithm="A*", leg_cache=None):
    key = (algorithm, start, goal)
    if leg_cache is not None and key in leg_cache:
        return leg_cache[key]
    leg = ucs(network, start, goal) if algorithm == "UCS" else astar(network, start, goal)
    if leg_cache is not None:
        leg_cache[key] = leg
    return leg


def outside_temperature_minutes(start_temp, rate, duration, minimum, maximum):
    if duration <= 0:
        return 0
    if rate == 0:
        return duration if start_temp < minimum or start_temp > maximum else 0
    points = [0, duration]
    for limit in (minimum, maximum):
        crossing = (limit - start_temp) / rate
        if 0 < crossing < duration:
            points.append(crossing)
    points.sort()
    outside = 0
    for i in range(len(points) - 1):
        mid_temp = start_temp + rate * ((points[i] + points[i + 1]) / 2)
        if mid_temp < minimum or mid_temp > maximum:
            outside += points[i + 1] - points[i]
    return outside


def evaluate_route(data, vehicle, route, algorithm="A*", leg_cache=None):
    network, depot = data["network"], data["depot"]
    location, now = depot, vehicle["departure"]
    temp = vehicle["temperature"]
    net_rate = vehicle["warming"] - vehicle["cooling"]
    exposure = total_distance = total_travel = total_wait = total_late = weighted_late = 0
    records, warnings, full_path = [], [], [depot]
    weights = {"high": 3, "medium": 2, "low": 1}

    for clinic_name in route:
        leg = get_leg(network, location, clinic_name, algorithm, leg_cache)
        if leg["path"] is None:
            return {"feasible": False, "cost": math.inf, "records": records, "warnings": [f"No available road from {location} to {clinic_name}."], "path": full_path}

        travel, distance = leg["time"], leg["distance"]
        total_travel += travel
        total_distance += distance
        full_path.extend(leg["path"][1:])

        clinic = data["clinics"][clinic_name]
        vax = data["vaccines"][clinic["vaccine"]]
        temp_before = temp

        exposure += outside_temperature_minutes(temp, net_rate, travel, vax["min_temp"], vax["max_temp"])
        temp += net_rate * travel

        arrival = now + travel
        start = max(arrival, clinic["open"])
        waiting = start - arrival
        finish = start + clinic["service"]
        lateness = max(0, finish - clinic["close"])

        exposure += outside_temperature_minutes(temp, net_rate, waiting, vax["min_temp"], vax["max_temp"])
        temp += net_rate * waiting

        temp += vehicle["opening_rise"]
        exposure += outside_temperature_minutes(temp, net_rate, clinic["service"], vax["min_temp"], vax["max_temp"])
        temp += net_rate * clinic["service"]

        total_wait += waiting
        total_late += lateness
        weighted_late += lateness * weights[clinic["priority"]]

        stop_warnings = []
        if temp < vax["min_temp"] or temp > vax["max_temp"]:
            stop_warnings.append("Temperature outside configured range.")
        if lateness > 0:
            stop_warnings.append("Clinic delivery window missed.")
        if data["date"] > vax["expiry"]:
            stop_warnings.append("Vaccine batch is expired on the delivery date.")

        records.append({
            "clinic": clinic_name,
            "path": leg["path"],
            "travel": travel,
            "distance": distance,
            "arrival": arrival,
            "start": start,
            "finish": finish,
            "waiting": waiting,
            "lateness": lateness,
            "temperature_before": temp_before,
            "temperature_after": temp,
            "exposure": exposure,
            "warnings": stop_warnings,
        })
        warnings.extend(f"{clinic_name}: {w}" for w in stop_warnings)
        now, location = finish, clinic_name

    return_leg = get_leg(network, location, depot, algorithm, leg_cache)
    if return_leg["path"] is not None:
        total_travel += return_leg["time"]
        total_distance += return_leg["distance"]
        full_path.extend(return_leg["path"][1:])
        return_time = now + return_leg["time"]
    else:
        return_time = math.inf
        warnings.append(f"No return road from {location} to depot.")

    duration = math.inf if math.isinf(return_time) else return_time - vehicle["departure"]
    if duration > vehicle["hold"]:
        warnings.append("Configured safe transport duration exceeded.")

    cost = math.inf if math.isinf(return_time) else (
        total_travel + total_distance * 0.5 + weighted_late * 10 + exposure * 20
    )
    return {
        "feasible": not math.isinf(return_time),
        "cost": cost,
        "records": records,
        "warnings": warnings,
        "path": full_path,
        "travel": total_travel,
        "distance": total_distance,
        "wait": total_wait,
        "late": total_late,
        "exposure": exposure,
        "duration": duration,
        "return_time": return_time,
    }


# ============================================================
# 6. HILL CLIMBING & GENETIC ALGORITHM
# ============================================================

def route_cost(data, vehicle, route, leg_cache=None):
    return evaluate_route(data, vehicle, route, leg_cache=leg_cache)["cost"]


def hill_climbing(data, vehicle, clinics, restarts=3):
    started = time.perf_counter()
    leg_cache = {}
    if len(clinics) < 2:
        route = clinics[:]
        return route, route_cost(data, vehicle, route, leg_cache), time.perf_counter() - started

    best_overall, best_overall_cost = clinics[:], math.inf
    for _ in range(restarts):
        current = clinics[:]
        random.shuffle(current)
        current_cost = route_cost(data, vehicle, current, leg_cache)
        while True:
            best_route, best_cost = current, current_cost
            for i in range(len(current)):
                for j in range(i + 1, len(current)):
                    cand = current[:]
                    cand[i], cand[j] = cand[j], cand[i]
                    cand_cost = route_cost(data, vehicle, cand, leg_cache)
                    if cand_cost < best_cost:
                        best_route, best_cost = cand, cand_cost
            if best_cost < current_cost:
                current, current_cost = best_route, best_cost
            else:
                break
        if current_cost < best_overall_cost:
            best_overall, best_overall_cost = current, current_cost
    return best_overall, best_overall_cost, time.perf_counter() - started


def crossover(parent1, parent2):
    if len(parent1) < 2:
        return parent1[:]
    left = random.randint(0, len(parent1) - 2)
    right = random.randint(left + 1, len(parent1) - 1)
    child = [None] * len(parent1)
    child[left:right + 1] = parent1[left:right + 1]
    remaining = iter(c for c in parent2 if c not in child)
    return [c if c is not None else next(remaining) for c in child]


def genetic_algorithm(data, vehicle, clinics):
    started = time.perf_counter()
    leg_cache, cost_cache = {}, {}
    if len(clinics) < 2:
        route = clinics[:]
        return route, route_cost(data, vehicle, route, leg_cache), time.perf_counter() - started

    def cached_cost(route):
        key = tuple(route)
        if key not in cost_cache:
            cost_cache[key] = route_cost(data, vehicle, route, leg_cache)
        return cost_cache[key]

    pop_size, generations, mutation_rate = 24, 70, 0.15
    population = [random.sample(clinics, len(clinics)) for _ in range(pop_size)]

    for _ in range(generations):
        population.sort(key=cached_cost)
        next_pop = population[:2]
        while len(next_pop) < pop_size:
            p1 = random.choice(population[:pop_size // 2])
            p2 = random.choice(population[:pop_size // 2])
            child = crossover(p1, p2)
            if random.random() < mutation_rate:
                i, j = random.randrange(len(child)), random.randrange(len(child))
                child[i], child[j] = child[j], child[i]
            next_pop.append(child)
        population = next_pop

    population.sort(key=cached_cost)
    best = population[0]
    return best, cached_cost(best), time.perf_counter() - started


# ============================================================
# 7. EXPERT SYSTEM
# ============================================================

def expert_system(data, vehicle, route_result):
    findings = []
    for rec in route_result["records"]:
        clinic = data["clinics"][rec["clinic"]]
        vax = data["vaccines"][clinic["vaccine"]]
        temp = rec["temperature_after"]
        if temp < vax["min_temp"] or temp > vax["max_temp"]:
            findings.append(f"{clinic['name']}: simulated temperature {temp:.1f} C is outside {vax['min_temp']} to {vax['max_temp']} C. Flag the load for quality assessment.")
        if rec["lateness"] > 0:
            findings.append(f"{clinic['name']}: delivery finishes {rec['lateness']:.0f} minutes after closing time.")
        if data["date"] > vax["expiry"]:
            findings.append(f"{clinic['name']}: {vax['name']} is expired on the planned date.")
        if clinic["priority"] == "high" and rec["lateness"] > 0:
            findings.append(f"{clinic['name']}: high-priority clinic is late; consider another vehicle or route.")
    if route_result.get("duration", 0) > vehicle["hold"]:
        findings.append(f"{vehicle['name']}: route duration exceeds configured cold-box hold time.")
    return findings


# ============================================================
# 8. PLANNER, METRICS, AND REPORT
# ============================================================

def plan_deliveries(data):
    print("\n========== INPUT VALIDATION ==========")
    for vax_name, vax in data["vaccines"].items():
        required = sum(c["demand"] for c in data["clinics"].values() if c["vaccine"] == vax_name)
        print(f"{vax_name}: {required} requested / {vax['stock']} in stock")
        if required > vax["stock"]:
            print(f"ERROR: Insufficient stock for {vax_name}. Planning stopped.")
            return None

    assignments, csp_stats = assign_vehicles(data)
    if assignments is None:
        print("ERROR: CSP could not find a valid vehicle assignment.")
        return None

    plan = {"assignments": assignments, "routes": {}, "csp": csp_stats, "ga_seconds": 0, "hc_seconds": 0, "findings": []}

    print("\n========== CSP VEHICLE ASSIGNMENTS ==========")
    for idx, v in enumerate(data["vehicles"]):
        assigned = [name for name, v_idx in assignments.items() if v_idx == idx]
        print(f"{v['name']}: {assigned if assigned else 'No clinics assigned'}")

    print("\n========== ROUTE OPTIMIZATION AND SCHEDULE ==========")
    for idx, v in enumerate(data["vehicles"]):
        clinics = [name for name, v_idx in assignments.items() if v_idx == idx]
        if not clinics:
            continue
        ga_route, ga_cost, ga_time = genetic_algorithm(data, v, clinics)
        _, hc_cost, hc_time = hill_climbing(data, v, clinics)
        plan["ga_seconds"] += ga_time
        plan["hc_seconds"] += hc_time
        result = evaluate_route(data, v, ga_route)
        plan["routes"][idx] = {"route": ga_route, "result": result, "ga_cost": ga_cost, "hc_cost": hc_cost, "ga_time": ga_time, "hc_time": hc_time}

        print(f"\nVehicle: {v['name']}")
        print("Genetic Algorithm route:", " -> ".join([data["depot"]] + ga_route + [data["depot"]]))
        print(f"GA objective cost: {ga_cost:.2f} | Hill Climbing cost: {hc_cost:.2f}")
        print(f"GA time: {ga_time:.4f}s | Hill Climbing time: {hc_time:.4f}s")
        print("Full road path:", " -> ".join(result["path"]))

        for rec in result["records"]:
            print(f"\n  {rec['clinic']} | Path: {' -> '.join(rec['path'])}")
            print(f"    Arrival: {show_time(rec['arrival'])} | Wait: {rec['waiting']:.0f}m | Service: {show_time(rec['start'])}-{show_time(rec['finish'])}")
            print(f"    Temp: {rec['temperature_after']:.1f} C | Exposure: {rec['exposure']:.0f}m | Status: {'LATE' if rec['lateness'] > 0 else 'ON TIME'}")

        print("\n  Return to depot:", show_time(result.get("return_time")))
        findings = expert_system(data, v, result)
        plan["findings"].extend(findings)
        for finding in findings:
            print("  EXPERT SYSTEM:", finding)

    plan["metrics"] = calculate_metrics(data, plan)
    return plan


def calculate_metrics(data, plan):
    m = {
        "total_distance": 0, "total_travel": 0, "total_wait": 0, "total_duration": 0,
        "total_lateness": 0, "late_clinics": 0, "on_time_clinics": 0,
        "temperature_violations": 0, "exposure_minutes": 0, "vehicles_used": 0,
        "vehicle_utilization": [], "total_clinics": len(data["clinics"]),
    }
    for idx, info in plan["routes"].items():
        v, res = data["vehicles"][idx], info["result"]
        m["total_distance"] += res.get("distance", 0)
        m["total_travel"] += res.get("travel", 0)
        m["total_wait"] += res.get("wait", 0)
        m["exposure_minutes"] += res.get("exposure", 0)
        m["total_duration"] += res.get("duration", 0)
        m["vehicles_used"] += 1
        for rec in res["records"]:
            vax = data["vaccines"][data["clinics"][rec["clinic"]]["vaccine"]]
            if rec["temperature_after"] < vax["min_temp"] or rec["temperature_after"] > vax["max_temp"]:
                m["temperature_violations"] += 1
            if rec["lateness"] > 0:
                m["late_clinics"] += 1
                m["total_lateness"] += rec["lateness"]
            else:
                m["on_time_clinics"] += 1
        doses = sum(data["clinics"][n]["demand"] for n, i in plan["assignments"].items() if i == idx)
        m["vehicle_utilization"].append((v["name"], 100 * doses / v["capacity"]))
    return m


def print_performance(data, plan):
    m = plan["metrics"]
    print("\n========== PERFORMANCE EVALUATION ==========")
    print(f"Clinics served: {m['total_clinics']} (On-time: {m['on_time_clinics']}, Late: {m['late_clinics']})")
    print(f"Total distance: {m['total_distance']:.2f} km | Travel time: {m['total_travel']:.1f} min | Duration: {m['total_duration']:.1f} min")
    print(f"Waiting: {m['total_wait']:.1f} min | Lateness: {m['total_lateness']:.1f} min | Vehicles used: {m['vehicles_used']}")
    print(f"Temperature violations: {m['temperature_violations']} | Simulated exposure: {m['exposure_minutes']:.1f} min")
    print(f"CSP: {plan['csp']['attempts']} attempts ({plan['csp']['seconds']:.6f}s) | GA: {plan['ga_seconds']:.6f}s | HC: {plan['hc_seconds']:.6f}s")
    print("\nVehicle utilization:")
    for name, pct in m["vehicle_utilization"]:
        print(f"  {name}: {pct:.1f}%")


def compare_pathfinding(data):
    print("\n========== PATHFINDING ALGORITHM COMPARISON ==========")
    locations = list(data["network"]["coordinates"])
    if len(locations) < 2:
        return
    start = data["depot"]
    goal = next((name for name in data["clinics"] if name != start), locations[-1])
    print(f"Comparing paths from {start} to {goal}:")
    for res in compare_search_algorithms(data["network"], start, goal):
        if res["path"] is None:
            print(f"{res['algorithm']}: no path found")
        else:
            print(f"{res['algorithm']}: {' -> '.join(res['path'])} | {res['time']:.1f} min | {res['distance']:.2f} km | {res['expanded']} expanded | {res['seconds']:.6f}s")


def save_report(data, plan, filename="coldchain_report.txt"):
    with open(filename, "w", encoding="utf-8") as f:
        f.write("COLDCHAIN AI - DELIVERY PLAN REPORT\n" + "=" * 45 + "\n")
        f.write(f"Depot: {data['depot']}\nDelivery date: {data['date']}\n\nVEHICLE ASSIGNMENTS\n")
        for idx, v in enumerate(data["vehicles"]):
            assigned = [n for n, i in plan["assignments"].items() if i == idx]
            f.write(f"{v['name']}: {', '.join(assigned) or 'None'}\n")
        f.write("\nROUTES AND SCHEDULES\n")
        for idx, info in plan["routes"].items():
            f.write(f"\n{data['vehicles'][idx]['name']}: {' -> '.join(info['route'])}\n")
            for rec in info["result"]["records"]:
                f.write(f"{rec['clinic']}: arrival {show_time(rec['arrival'])}, finish {show_time(rec['finish'])}, temperature {rec['temperature_after']:.1f} C\n")
        f.write("\nPERFORMANCE\n")
        for key, value in plan["metrics"].items():
            f.write(f"{key}: {value}\n")
        f.write("\nEXPERT SYSTEM FINDINGS\n")
        f.write("\n".join(f"- {item}" for item in plan["findings"]) + "\n" if plan["findings"] else "No rule-based warnings.\n")
        f.write("\nNote: Temperature figures are illustrative simulation outputs, not validated vaccine stability measurements.\n")
    print(f"\nReport saved as: {filename}")


# ============================================================
# 9. DYNAMIC REPLANNING
# ============================================================

def apply_disruption(data):
    print("\n========== DYNAMIC REPLANNING ==========")
    print("1. Road closure\n2. Traffic congestion\n3. Vehicle breakdown\n4. No disruption")
    choice = input("Choice: ").strip()

    if choice in ("1", "2"):
        first, second = ask_text("Road start location: "), ask_text("Road end location: ")
        roads = data["network"]["roads"]
        if second not in roads.get(first, {}):
            print("That road does not exist.")
            return False
        if choice == "1":
            roads[first][second]["blocked"] = True
            if first in roads.get(second, {}):
                roads[second][first]["blocked"] = True
            print(f"Road {first} - {second} has been closed.")
        else:
            factor = ask_number("Traffic multiplier (e.g. 1.5 means 50% slower): ", 1)
            roads[first][second]["traffic"] = factor
            if first in roads.get(second, {}):
                roads[second][first]["traffic"] = factor
            print("Traffic conditions updated.")
        return True

    if choice == "3":
        for idx, v in enumerate(data["vehicles"], 1):
            print(f"{idx}. {v['name']} ({'available' if v['available'] else 'unavailable'})")
        number = ask_integer("Vehicle number that broke down: ", 1)
        if number > len(data["vehicles"]):
            print("Invalid vehicle number.")
            return False
        data["vehicles"][number - 1]["available"] = False
        print(f"{data['vehicles'][number - 1]['name']} is now unavailable.")
        return True

    if choice == "4":
        return False

    print("Invalid choice.")
    return False


# ============================================================
# 10. MAIN PROGRAM
# ============================================================

def main():
    try:
        data = collect_data()
        print("\nPlanning the original delivery schedule...")
        plan = plan_deliveries(data)
        if plan is None:
            return
        compare_pathfinding(data)
        print_performance(data, plan)
        save_report(data, plan)

        if ask_yes_no("\nSimulate an unexpected event and replan? (y/n): ", "n"):
            if apply_disruption(data):
                print("\nRecalculating the delivery plan with updated conditions...")
                revised = plan_deliveries(data)
                if revised is not None:
                    print_performance(data, revised)
                    save_report(data, revised, "coldchain_revised_report.txt")
                else:
                    print("Could not find a feasible revised assignment.")
    except KeyboardInterrupt:
        print("\nOperation cancelled by user.")
    except (KeyError, ValueError, IndexError) as error:
        print("\nInput or planning problem:", error)


if __name__ == "__main__":
    main()
