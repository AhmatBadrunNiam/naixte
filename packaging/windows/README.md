# Standalone Windows installer

The Windows package runs NAIXTE without Docker Desktop, GHCR, or a separate PostgreSQL installation. It bundles the Next.js standalone server, Node.js, PostgreSQL 17.12, Prisma migrations, and the built-in template seed.

Use `NaixteSetup.exe` for normal installation. It requests administrator approval, runs the embedded per-machine MSI, and starts NAIXTE after installation. The launcher stores application settings and the PostgreSQL data directory in `%ProgramData%\NAIXTE`. Designs remain in that local PostgreSQL database across application updates.

The launcher starts PostgreSQL on `127.0.0.1:54321` (unless a custom external `DATABASE_URL` such as Supabase is set in `%ProgramData%\NAIXTE\.env`), runs migrations and the template seed, starts NAIXTE on `127.0.0.1:3000`, and opens NAIXTE in a clean desktop app window. On startup it checks `https://github.com/AhmatBadrunNiam/naixte/releases/latest` silently and prompts to auto-update only when a newer version exists.

Build locally from the repository root with PowerShell (automatically reads `version` from `package.json` when `-Version` is omitted):

```powershell
pwsh -NoProfile -File packaging/windows/standalone/build-standalone.ps1
```

Or publish a new desktop release automatically via GitHub Actions by pushing a semver tag (`git tag v0.31.0 && git push origin v0.31.0`) or running the `Windows installer` workflow manually.

The build downloads these verified runtime inputs when absent from `packaging/windows/standalone/downloads`:

- Node.js `22.14.0` Windows x64 ZIP
- PostgreSQL `17.12-1` Windows x64 binaries ZIP

Each local build is written to a timestamped folder such as `builds/NAIXTE-0.23.2-20261116-114530/`, containing `NaixteSetup.exe` and `NaixteSetup.msi`. The `Windows installer` GitHub Actions workflow uploads those timestamped files and publishes them under the canonical `NaixteSetup.exe` and `NaixteSetup.msi` release asset names. The standalone package has no GHCR visibility requirement.
