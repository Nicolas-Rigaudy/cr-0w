# Reproduce a CI failure locally

A test passes here and fails on the runner. The runner has no cdx, no `local/`, no owner environment, and Python 3.12 with four pip packages (`.github/workflows/ci.yml`). `bwrap` gives the same condition: empty home, cleared environment, fresh clone.

## Setup (once per investigation, from the checkout)

```bash
T=/tmp/crow-ci; mkdir -p $T/work
export UV_PYTHON_INSTALL_DIR=$T/py
uv venv --python 3.12 --managed-python $T/venv
uv pip install --python $T/venv/bin/python pytest pytest-timeout pyyaml markdown
git clone -q --no-local . $T/work/cr-0w      # committed state
git diff HEAD | git -C $T/work/cr-0w apply   # plus uncommitted edits, if any
cat > $T/ci.sh <<'SH'
#!/bin/bash
T=/tmp/crow-ci
exec bwrap --ro-bind / / --dev /dev --proc /proc --tmpfs /home --tmpfs /run --tmpfs /tmp \
  --bind $T/work /home/user/work --ro-bind $T/venv $T/venv --ro-bind $T/py $T/py \
  --unshare-pid --die-with-parent --clearenv --setenv HOME /home/user --setenv CI true --setenv LANG C.UTF-8 \
  --setenv PATH $T/venv/bin:/usr/local/bin:/usr/bin:/bin --setenv PYTEST_ADDOPTS --timeout=180 \
  --chdir /home/user/work/cr-0w "$@"
SH
```

## Run

- One file: `bash /tmp/crow-ci/ci.sh python -m pytest -q tests/test_x.py`.
- Whole suite: `bash /tmp/crow-ci/ci.sh python -m pytest -q tests`. CI adds `-x`; leave it out to see every failure.
- Faster: split the files over about five clones in parallel. Splitting changes the order and exposes tests that rely on state leaked by an earlier file. Confirm with the file alone.

## Known causes

- `crow-runs` reads the default account at import. A test that loads it sets `CROW_ACCOUNT` itself.
- cdx's price table hides a gap in `crow_lib.EXTRA_PRICES`. When the default models change, the replaced ids stay in the table.
- `crow-check` prints the first 400 characters of ruff's output. Run `ruff check .` for the full list.
- System tools in `/usr/bin` stay visible (tmux, ruff, shellcheck). The macOS runner is not covered.
