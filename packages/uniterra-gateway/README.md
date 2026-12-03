# uniterra-gateway

The headless backend's published record, mounted by the generated `gateway`
profile.

The profile's Web surface already serves the GUI and the API. This bundle adds
the one thing a second frontend needs: an address. When the Host that mounts the
row settles, the plugin writes one owner-only record under the product home:

```json
{
  "schemaVersion": 1,
  "pid": 1234,
  "home": "/Users/you/.uniterra",
  "origin": "http://127.0.0.1:3080",
  "url": "http://127.0.0.1:3080/?token=…",
  "injections": [],
  "startedAt": "2026-12-03T00:00:00.000Z",
  "version": "0.23.0"
}
```

`uniterra status` reads it, `uniterra start` refuses a second gateway while the
health route answers for that pid and start time, `uniterra stop` asks before it
signals, and the desktop shell's external-gateway seam reads the same record.
The plugin removes the record on disposal only when it still belongs to this
process.

The record is written by the gateway, never by the CLI; the CLI writes only the
`launch.json` fact beside it. `GET /uniterra/gateway/health` is the one
unauthenticated route: it reports the pid, the start time and the version, and
nothing that the owner-only file does not already hold.

See `cordis.patch.yml` for the row and `AGENTS.md` for the branch map.
