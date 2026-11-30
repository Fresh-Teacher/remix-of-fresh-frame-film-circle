# Migration roadmap

## Finite FreshFlix homepage
- [x] Remove the homepage infinite grid and scroll-triggered pagination; preserve category-page feeds.
- [x] Keep four featured VJ shelves and all VJ quick links; add all 19 translated genre shelves.
- [ ] Verify genre coverage, mobile/desktop swiping, footer access and category navigation.

## FreshFlix playback startup
- [x] Exempt FreshFlix from library tap interception while preserving library behavior.
- [x] Simplify startup boundaries, retain Vidstack, and provide slow-playback recovery.
- [x] Verify real playback on mobile/desktop and 64 focused playback/hydration regression tests.
- [ ] Apply fast-start/HLS media optimization; blocked because the movies use third-party hosting that the user does not control.

## Local-first FreshFlix browsing
- [x] Render home, VJ, translated catalog, search matches and exploration cards from local JSON.
- [x] Resolve missing movie details on opening, retaining local playback when TMDB is unavailable.
- [x] Verify SSR cards, navigation, API savings and existing FreshFlix tests.

- [x] Restore all 620 unique original media assets (621 source pointers, with one duplicate).
- [x] Copy the Fresh Teacher app source, routes, and export tooling.
- [x] Install the additional runtime and test packages without changing pinned TanStack versions.
- [x] Verify the build and complete source test suite.
- [x] Exercise the library and FreshFlix flows in mobile and desktop previews.
- [x] Verify live TMDB catalog data with the securely supplied API key.

## FreshFlix infinite-scroll optimization
- [x] Increase page batches and prefetch far enough ahead to avoid skeleton stalls.
- [x] Contain off-screen card rendering and stop automatic loading after three pages with a manual continuation.
- [x] Pre-index local genre membership so translated genre pages never scan TMDB during scrolling.
- [x] Reserve stable space for in-feed advertisements.
- [x] Preserve browsing position and loaded depth across movie-detail navigation and refreshes.
- [x] Run focused tests and verify the complete mobile browsing flow.

## FreshFlix catalog expansion
- [x] Validate the supplied private transaction template without exposing its credentials.
- [x] Harden resumable discovery, exact stream extraction, validation, and safe deduplication.
- [x] Crawl the complete category and generate a diagnostic review JSON in Files (4,607 releases across 72 nonempty pages).
- [x] Process all 4,607 releases and export 4,559 exact download links with validation results; 48 releases have no extracted link.
- [x] Use the newly supplied authorized transaction template to finish extraction and deliver the completed export and audit.
- [x] Run the verified-only merge: zero additions passed the existing checks, so the catalog remains unchanged at 1,099 movies.
- [ ] Expand the playable catalog; blocked by source responses (4,219 application/octet-stream and 198 text/html validation responses), 142 unparsed releases, 47 missing links, and one metadata mismatch. Required video/mp4 acceptance remains unchanged.
- [x] Run crawler and app tests and verify desktop/mobile fuzzy search (19 crawler tests, 389 app tests passing; 4 existing skips).
