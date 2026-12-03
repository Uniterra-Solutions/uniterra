# testing/docker — the isolated Linux suite

The flow models were built to sample a scratch machine, but they still ran on
whatever Node, pnpm and built tree the host happened to carry. This directory
puts the Linux half of the suite in one disposable image:

- Node 24.21.0, pnpm 11.28.5, git, rsync, a C toolchain and `procps`;
- the pinned `@deepseek-ai/dsh@0.2.2-rc.5` installed globally, anchored
  outside the checkout, so the flow models boot the launcher an installation
  carries rather than this tree's vendored build;
- the seven harnesses' generated arrays written to the host's
  `testing/generated/`, and nothing else shared.

```sh
testing/docker/run.sh                    # build, then run F1–F5 and F7
UNITERRA_TEST_MODELS="F1 F5" testing/docker/run.sh
testing/docker/run.sh --no-build          # reuse the last image
```

`run-inside.sh` runs the architecture gates, installs the CLI into a scratch
home (`--bin-dir`/`--data-dir` under `/tmp`), asserts that `--help` does not
create its `DSH_HOME`, and then runs the models. It fails if `~/.uniterra` or
`~/.dsh` appears: the container must not touch a real product home.

F6 (Electron, the app icon, the launch agent) is **not** run here. A Linux
container cannot judge macOS Electron or launchd behaviour; that model stays on
the macOS job in `.github/workflows/verify.yml`.

The image is built from the repository context, so a source change rebuilds the
image. The Docker layer cache keeps an unchanged dependency install. The
vendored tree is copied as source for the gates and for the macOS job; it is not
built here.
