#!/usr/bin/env python3
"""Compares the SDK's view of the Ghala API with the real spec, or refreshes that view.

    python3 scripts/sync-spec.py path/to/openapi.yaml            # check: exit 1 on drift
    python3 scripts/sync-spec.py path/to/openapi.yaml --write    # refresh spec/ghala.snapshot.json

The snapshot holds, for every operation the SDK covers, its method, path, scopes and body fields, and for every
answer shape the SDK types, its required and known fields. A drift is a change in any of them, or a new
operation in a tag the SDK covers that nobody has decided about yet (see spec/operations.json).

Needs PyYAML:  pip install pyyaml
"""
import json
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
SNAPSHOT = ROOT / "spec" / "ghala.snapshot.json"
SCOPE = ROOT / "spec" / "operations.json"
METHODS = ("get", "post", "put", "patch", "delete")


def resolve(spec, node):
    while isinstance(node, dict) and "$ref" in node:
        target = spec
        for part in node["$ref"].lstrip("#/").split("/"):
            target = target[part]
        node = target
    return node


def fields(spec, node, seen=None):
    """Property names and required names of a schema, through $ref, allOf, oneOf and anyOf."""
    seen = seen or set()
    node = resolve(spec, node)
    if not isinstance(node, dict) or id(node) in seen:
        return set(), set()
    seen.add(id(node))
    props = set((node.get("properties") or {}).keys())
    required = set(node.get("required") or [])
    for key in ("allOf", "oneOf", "anyOf"):
        for part in node.get(key) or []:
            p, r = fields(spec, part, seen)
            props |= p
            if key == "allOf":
                required |= r
    return props, required


def json_schema(content):
    return ((content or {}).get("application/json") or {}).get("schema")


def snapshot(spec, scope):
    operations = {}
    by_id = {}
    for path, item in spec["paths"].items():
        for method in METHODS:
            op = (item or {}).get(method)
            if op:
                by_id[op["operationId"]] = (method, path, op)

    for op_id in sorted(scope["covered"]):
        if op_id not in by_id:
            operations[op_id] = {"missing": True}
            continue
        method, path, op = by_id[op_id]
        scopes = sorted({s for sec in op.get("security") or [] for names in sec.values() for s in names})
        body = json_schema((op.get("requestBody") or {}).get("content"))
        body_props, body_required = fields(spec, body) if body else (set(), set())
        statuses = sorted(str(c) for c in op["responses"] if str(c).startswith("2"))
        operations[op_id] = {
            "method": method.upper(),
            "path": path,
            "scopes": scopes,
            "body": sorted(body_props),
            "body_required": sorted(body_required),
            "success": statuses,
            "query": sorted(
                p["name"] for p in (item_params(spec, op, spec["paths"][path]))
            ),
        }

    schemas = {}
    for name in scope["schemas"]:
        node = spec["components"]["schemas"].get(name)
        if node is None:
            schemas[name] = {"missing": True}
            continue
        props, required = fields(spec, node)
        schemas[name] = {"required": sorted(required), "properties": sorted(props)}

    # Operations in a tag the SDK covers that nobody has placed yet.
    decided = set(scope["covered"]) | set(scope["not_covered"])
    undecided = []
    for op_id, (method, path, op) in sorted(by_id.items()):
        tag = (op.get("tags") or ["-"])[0]
        if tag not in scope["covered_tags"] or op_id in decided:
            continue
        undecided.append(f"{method.upper()} {path} ({op_id}, tag {tag})")

    tags = sorted({(op.get("tags") or ["-"])[0] for _, _, op in by_id.values()})
    unknown_tags = [t for t in tags if t not in scope["out_of_scope_tags"] and t not in scope["covered_tags"]]

    return {
        "api_version": str(spec["info"].get("version")),
        "operations": operations,
        "schemas": schemas,
        "undecided_operations": undecided,
        "unknown_tags": unknown_tags,
    }


def item_params(spec, op, path_item):
    params = []
    for p in (path_item.get("parameters") or []) + (op.get("parameters") or []):
        p = resolve(spec, p)
        if p.get("in") == "query":
            params.append(p)
    return params


def diff(old, new, prefix=""):
    lines = []
    if isinstance(old, dict) and isinstance(new, dict):
        for key in sorted(set(old) | set(new)):
            if key not in old:
                lines.append(f"+ {prefix}{key}")
            elif key not in new:
                lines.append(f"- {prefix}{key}")
            else:
                lines += diff(old[key], new[key], f"{prefix}{key}.")
    elif old != new:
        lines.append(f"~ {prefix.rstrip('.')}: {json.dumps(old)} -> {json.dumps(new)}")
    return lines


def main(argv):
    args = [a for a in argv[1:] if not a.startswith("--")]
    if len(args) != 1:
        print(__doc__)
        return 2
    spec = yaml.safe_load(Path(args[0]).read_text())
    scope = json.loads(SCOPE.read_text())
    fresh = snapshot(spec, scope)

    problems = []
    for name, op in fresh["operations"].items():
        if op.get("missing"):
            problems.append(f"The SDK covers {name}, which is not in the spec any more.")
    for name, sc in fresh["schemas"].items():
        if sc.get("missing"):
            problems.append(f"The SDK types {name}, which is not in the spec any more.")
    for tag in fresh["unknown_tags"]:
        problems.append(f"The spec has a new tag, {tag}. Add it to covered_tags or out_of_scope_tags in spec/operations.json.")
    for op in fresh["undecided_operations"]:
        problems.append(f"New operation in a covered tag: {op}. Cover it, or list it under not_covered with a reason.")

    if "--write" in argv:
        SNAPSHOT.write_text(json.dumps(fresh, indent=2, sort_keys=True) + "\n")
        print(f"Wrote {SNAPSHOT.relative_to(ROOT)} (API version {fresh['api_version']}).")
        for p in problems:
            print("Decide:", p)
        return 0

    old = json.loads(SNAPSHOT.read_text()) if SNAPSHOT.exists() else {}
    changes = diff(old, fresh)
    if not changes and not problems:
        print(f"No drift: the SDK matches the spec (API version {fresh['api_version']}).")
        return 0

    print("The Ghala API has drifted from what this SDK was built against.\n")
    for p in problems:
        print(" *", p)
    for c in changes:
        print("  ", c)
    print("\nFix the SDK for each change, then run:")
    print("  python3 scripts/sync-spec.py path/to/openapi.yaml --write")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv))
