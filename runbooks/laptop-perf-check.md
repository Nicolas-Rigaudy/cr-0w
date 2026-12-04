# Laptop performance check (Linux, Intel iGPU)

Use this when the owner says the laptop, a browser app or a WebGL page feels slow. Every step is read-only unless it is marked otherwise. Never open windows on the live desktop.

## 1. Power state first (most common cause)

```bash
cat /sys/class/power_supply/AC*/online            # 1 = on AC
cat /sys/class/power_supply/BAT*/{status,capacity,energy_full,energy_full_design,cycle_count}
powerprofilesctl get; powerprofilesctl list        # "placeholder" driver = no firmware profile
cat /sys/devices/system/cpu/cpu0/cpufreq/energy_performance_preference
for d in /sys/class/powercap/intel-rapl*:0; do echo "$d $(cat $d/constraint_0_power_limit_uw) $(cat $d/constraint_1_power_limit_uw)"; done
```

The MMIO limits (`intel-rapl-mmio:0`) are the ones the firmware enforces. On a battery they can sit well below the MSR limits.

## 2. CPU clocks under load

Run N busy loops and sample the clocks and the package temperature every 3 s:
```bash
N=1; S=15; for i in $(seq $N); do timeout $S sh -c 'while :; do :; done' & done
for t in $(seq $((S/3))); do sleep 3; awk '/MHz/{print int($4)}' /proc/cpuinfo | sort -n | sed -n '1p;$p' | paste -sd-; sensors | awk '/Package id 0/{print $4}'; done; wait
```
Run it with N=1 and N=all cores, on battery and on AC.
- If a single core stays at a flat clock well under max at normal temperatures, the firmware is capping it. It is not a thermal limit.
- Check `/sys/devices/system/cpu/cpu0/thermal_throttle/*` before blaming heat.
- To try the performance profile, get the owner's OK first and set it back afterwards: `powerprofilesctl set performance` … `powerprofilesctl set balanced`.

## 3. GPU and browsers

- `glxinfo -B`, `vulkaninfo --summary`: the renderer must be the real GPU, not llvmpipe.
- Headless Chromium uses SwiftShader (software) by default. Always pass `--use-angle=gl --enable-gpu --ignore-gpu-blocklist` (or `--use-angle=vulkan`) for benchmarks. For setup, see `headless-webgl-render.md`.
- Firefox-based browsers: run headless with `--screenshot` on a throwaway profile (`--profile <dir> --no-remote`), with a page that prints the WebGL renderer and the extensions to test.
  - The renderer string is sanitized ("Intel(R) HD Graphics, or similar") but still means hardware.
  - `EXT_disjoint_timer_query_webgl2` is always hidden from web pages, so in-app GPU timers read "not measurable". Use a Chromium browser for GPU timings.
  - Check `gfx.blacklist.*.failureid` in the profile's `prefs.js`. A blocklisted `accelerated-canvas2d` means Canvas2D runs on the CPU.

## 4. Background load

```bash
uptime; ps -eo pcpu,etimes,comm --sort=-pcpu | head -20
```
Look for short-lived interpreters spawned again and again by polling (agents, dashboards, launchers), and for game launchers left open.

## 5. Report

- Write it in the vault research folder, with a table per area that shows battery and AC side by side.
- Rank the causes.
- Give fixes as copy-paste commands with their undo. The owner approves each one. Driver, power and browser settings stay untouched until then.
