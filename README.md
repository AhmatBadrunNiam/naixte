# NAIXTE

Studio presentasi dan desain grafis berbasis AI.

## Menjalankan

```bash
git clone https://github.com/AhmatBadrunNiam/naixte.git
cd naixte
npm install
cp .env.example .env   # isi DATABASE_URL
npm run db:setup
npm run dev            # http://localhost:3000
```

## Pemeriksaan sebelum push

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

Dokumen teknis ada di [`docs/`](docs) dan [`naixte/HANDOVER_CLAUDE.md`](naixte/HANDOVER_CLAUDE.md).

## Lisensi

[MIT](LICENSE)
