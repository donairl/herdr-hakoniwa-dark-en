"""Antigravity's own usage record, read only.

Prints one JSON line: tokens (input + output; cache_read_tokens is not counted) and the number of model responses
in the last 5 hours and 24 hours, taken from Antigravity's local transcript logs. Antigravity has no local quota
value, so no "percent" is made up: the mod shows these counts and says the limit is not available.
"""
from datetime import datetime
import json
import os
import pathlib
import sys
import time


def log_roots():
    home = pathlib.Path(os.path.expanduser('~')) / '.gemini'
    return [home / 'antigravity-cli' / 'brain', home / 'antigravity' / 'brain']


def main():
    roots = [r for r in log_roots() if r.is_dir()]
    if not roots:
        print(json.dumps({'ok': False, 'reason': 'no_logs'}))
        return
    now_s = time.time()
    now_ms = int(now_s * 1000)
    cut24 = now_s - 24 * 3600
    cut5 = now_s - 5 * 3600
    out = {'ok': True, 'now': now_ms, 'h5': {'tokens': 0, 'answers': 0}, 'h24': {'tokens': 0, 'answers': 0}, 'last': None}
    for root in roots:
        for path in root.glob('*/.system_generated/logs/transcript.jsonl'):
            try:
                if path.stat().st_mtime < cut24:
                    continue
                with path.open('r', encoding='utf-8', errors='ignore') as f:
                    for line in f:
                        if not line.strip() or 'output_tokens' not in line:
                            continue
                        try:
                            obj = json.loads(line)
                        except ValueError:
                            continue
                        ts_str = obj.get('created_at')
                        if not ts_str:
                            continue
                        try:
                            ts = datetime.fromisoformat(ts_str.replace('Z', '+00:00')).timestamp()
                        except ValueError:
                            continue
                        if ts < cut24:
                            continue
                        n = int(obj.get('input_tokens') or 0) + int(obj.get('output_tokens') or 0)
                        ts_ms = int(ts * 1000)
                        out['last'] = max(out['last'] or 0, ts_ms)
                        out['h24']['tokens'] += n
                        out['h24']['answers'] += 1
                        if ts >= cut5:
                            out['h5']['tokens'] += n
                            out['h5']['answers'] += 1
            except OSError:
                continue
    print(json.dumps(out))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
