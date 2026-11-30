<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- The imported app combines the Fresh Teacher library and FreshFlix media experience; preserve both route families and their separate styling because they share the same TanStack Start shell.
- Catalog ingestion stays offline with atomic per-release caches and an audit report; only metadata-matched, byte-validated exact source streams may be merged, so failed or interrupted imports cannot publish unverified movies.
- Stream-validation caches are versioned whenever acceptance rules change; HEAD must return 200, video/mp4 or application/octet-stream (Mobifliks serves real MP4s that way), and more than 10 MiB, then bytes 4-8 must be `ftyp`, so older cached approvals cannot bypass current checks.
- Download-link exports include unverified releases and their validation status separately from the active catalog, so extraction can finish without weakening playback acceptance.
- FreshFlix home, VJ/catalog pages, local search matches and exploration use local JSON cards with negative title/year IDs; positive IDs remain TMDB IDs, so browsing avoids metadata calls without breaking existing movie links.
- Only explicit metadata-dependent categories and opened movie details request TMDB; local detail enrichment preserves local title/year/identity and falls back to the local playable release when metadata is unavailable.
- Transfer the per-request Query cache with the router's dehydrate/hydrate hooks so SSR movie cards stay visible during hydration without repeating initial reads.
- FreshFlix browsing cards use portrait frames with contained poster images and matching skeletons; landscape backdrops remain reserved for featured imagery and playback so poster edges stay visible.
- FreshFlix playback retains Vidstack inside TanStack routes, mounts lazily only after interaction with one Suspense boundary and a retryable error boundary, and loads eagerly once mounted; this avoids redundant hydration gates without downloading media before a tap.
- The library early-tap queue must bypass FreshFlix paths and app markers on every click, including client navigation; this prevents library interception from delaying playback controls.
- FreshFlix home loads a finite set of local horizontal shelves through cached loader queries, with four VJ shelves and bounded translated genre shelves; keep pagination on category pages so the homepage footer remains reachable without adding scroll-triggered feeds.
