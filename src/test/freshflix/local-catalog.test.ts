import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findLugandaStreams, findLocalMovie, getVjCatalog, localMovieId } from "@/lib/freshflix/luganda-movies";

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("TMDB_API_KEY", "test-key");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

function catalogEntry() {
  const entry = findLugandaStreams("Dr. Dolittle 2", 2001)[0];
  if (!entry) throw new Error("Expected Dr. Dolittle 2 in the local catalog");
  return entry;
}

describe("Local-first movie browsing", () => {
  it("loads initial and remaining home shelves with zero TMDB calls", async () => {
    const fetcher = vi.fn(() => Promise.reject(new Error("TMDB unavailable")));
    vi.stubGlobal("fetch", fetcher);
    const { getHome, getHomeMore } = await import("@/lib/freshflix/movie-catalog");
    const first = await getHome();
    const more = await getHomeMore();
    expect(first.rows[0]?.items).toHaveLength(14);
    expect(first.rows).toHaveLength(5);
    expect(more.rows.length).toBeGreaterThan(0);
    expect(first.hero?.id).toBeLessThan(0);
    expect(first.heroTrailer).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(0);
  });

  it("loads VJ pages, translated pages and exploration locally", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const { getCategoryPage, getVjMoviesPage, getExplorePage } = await import("@/lib/freshflix/movie-catalog");
    const page = await getCategoryPage({ data: { slug: "luganda-translated", page: 1 } });
    const vj = await getVjMoviesPage({ data: { vj: "VJ Junior", offset: 0, limit: 12 } });
    const explore = await getExplorePage({ data: { page: 2 } });
    expect(page?.items).toHaveLength(24);
    expect(vj.items).toHaveLength(12);
    expect(vj.items.every((card) => card.lugandaVj === "VJ Junior")).toBe(true);
    expect(explore.items).toHaveLength(24);
    expect(explore.nextPage).toBe(3);
    expect(fetcher).toHaveBeenCalledTimes(0);
  });

  it("includes all 19 translated genres with matching bounded local movies on the finite homepage", async () => {
    const { GENRES, getCategoryBySlug, getCategorySlugByTitle } = await import("@/lib/freshflix/categories");
    const { getHome, getHomeMore } = await import("@/lib/freshflix/movie-catalog");
    const first = await getHome();
    const more = await getHomeMore();
    expect(more.rows).toHaveLength(19);
    expect(first.rows.map((row) => row.title)).toEqual([
      "Luganda Translated", "VJ Junior", "VJ Emmy", "VJ Muba", "VJ Ice P",
    ]);
    for (const [name, genreId] of GENRES) {
      const row = more.rows.find((shelf) => shelf.title === `Translated ${name}`);
      expect(row).toBeDefined();
      if (!row) throw new Error(`Missing shelf for ${name}`);
      expect(row.items.length).toBeGreaterThan(0);
      expect(row.items.length).toBeLessThanOrEqual(12);
      expect(row.items.every((movie) => movie.id < 0 && movie.genreIds?.includes(genreId))).toBe(true);
      const slug = getCategorySlugByTitle(row.title);
      expect(slug && getCategoryBySlug(slug)?.source).toEqual({ type: "luganda-genre", genreId });
    }
  });

  it("returns local fuzzy search matches without TMDB", async () => {
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const { searchMedia } = await import("@/lib/freshflix/movie-catalog");
    const results = await searchMedia({ data: { q: "dolitle" } });
    expect(results.some((card) => card.title === "Dr. Dolittle 2" && card.year === "2001")).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(0);
  });

  it("preserves title/year and playback identity while fetching missing details on opening", async () => {
    const entry = catalogEntry();
    const fetcher = vi.fn(async (url: URL) => ({ ok: true, json: async () => url.pathname.endsWith("/search/movie")
      ? { results: [{ id: 123, title: "Dr. Dolittle 2", release_date: "2001-01-01", poster_path: "/poster.jpg" }] }
      : { id: 123, title: "Different remote title", release_date: "2002-01-01", overview: "Missing plot", runtime: 90,
        videos: { results: [{ site: "YouTube", type: "Trailer", key: "trailer-key" }] } } }));
    vi.stubGlobal("fetch", fetcher);
    const { getDetail } = await import("@/lib/freshflix/movie-catalog");
    const detail = await getDetail({ data: { kind: "movie", id: localMovieId(entry) } });
    expect(detail.id).toBe(localMovieId(entry));
    expect(detail.title).toBe("Dr. Dolittle 2");
    expect(detail.year).toBe("2001");
    expect(detail.overview).toBe("Missing plot");
    expect(detail.trailerKey).toBe("trailer-key");
    expect(findLugandaStreams(detail.title, detail.year).map((stream) => stream.href)).toContain(entry.href);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await getDetail({ data: { kind: "movie", id: localMovieId(entry) } });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("keeps local movie details and streams available when TMDB fails", async () => {
    const entry = catalogEntry();
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("Offline"))));
    const { getDetail } = await import("@/lib/freshflix/movie-catalog");
    const detail = await getDetail({ data: { kind: "movie", id: localMovieId(entry) } });
    expect(detail.title).toBe("Dr. Dolittle 2");
    expect(detail.year).toBe("2001");
    expect(detail.trailerKey).toBeNull();
    expect(findLugandaStreams(detail.title, detail.year).map((stream) => stream.href)).toContain(entry.href);
  });

  it("shares local movie identity across VJs without colliding with TMDB IDs", () => {
    const entries = getVjCatalog("all", 0, Number.MAX_SAFE_INTEGER).items;
    const releases = entries.filter((entry) => entry.title === "Evil Dead Rise" && entry.year === 2023);
    expect(releases.length).toBeGreaterThan(1);
    expect(new Set(releases.map(localMovieId)).size).toBe(1);
    const id = localMovieId(catalogEntry());
    expect(id).toBeLessThan(0);
    expect(findLocalMovie(id)?.year).toBe(2001);
  });
});