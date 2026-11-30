import { z } from "zod";
import { TtlCache } from "./ttl-cache";
import {
  catalogKey,
  localMovieId,
  findLocalMovie,
  cleanLugandaTitle,
  getFeaturedLugandaCatalog,
  getRotatingVjPicks,
  getVjCatalog,
  getGenreCatalog,
  rotationSeed,
  seededRandom,
  splitByVj,
  listVjs,
  type LugandaMovie,
} from "./luganda-movies";
import { GENRES, getCategoryBySlug } from "./categories";
import { searchLugandaCatalog } from "./luganda-search";
import { dedupeAppend } from "./media-browsing";
import { FEED_PAGE_SIZE } from "./feed-config";

export type MediaKind = "movie" | "tv";
export type MediaCardData = {
  id: number;
  kind: MediaKind;
  title: string;
  poster: string | null;
  backdrop: string | null;
  year: string;
  rating: number;
  overview: string;
  lugandaVj?: string;
  genreIds?: number[];
  popularity?: number;
};
export type MediaDetail = MediaCardData & {
  genres: string[];
  runtime: string;
  tagline: string;
  trailerKey: string | null;
  cast: { name: string; character: string; photo: string | null }[];
  similar: MediaCardData[];
};

const IMG = "https://image.tmdb.org/t/p/";

const responseCache = new TtlCache<any>(600_000, 600);

// Static hosting (GitHub Pages) has no server: it reads public catalog data through
// the published app's /api/public/movie-data proxy, which keeps the TMDB key server-side.
const MOVIE_DATA_ORIGIN = import.meta.env["VITE_MOVIE_DATA_ORIGIN"] as string | undefined;

async function tmdb(path: string, params: Record<string, string> = {}) {
  const cacheKey = JSON.stringify([path, Object.entries(params).sort(([a], [b]) => a.localeCompare(b))]);
  const cached = responseCache.get(cacheKey);
  if (cached !== undefined) return cached;
  let res: Response;
  if (MOVIE_DATA_ORIGIN) {
    const url = new URL("/api/public/movie-data", MOVIE_DATA_ORIGIN);
    url.searchParams.set("path", path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    res = await fetch(url);
  } else {
    const key = process.env["TMDB_API_KEY"];
    if (!key) throw new Error("Movie data key is missing");
    const url = new URL(`https://api.themoviedb.org/3${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const headers: Record<string, string> = { accept: "application/json" };
    if (key.length > 40) headers["Authorization"] = `Bearer ${key}`;
    else url.searchParams.set("api_key", key);
    res = await fetch(url, { headers });
  }
  if (!res.ok) throw new Error(`Movie data request failed (${res.status})`);
  const value = await res.json();
  responseCache.set(cacheKey, value);
  return value as any;
}

/** Same call shape as a server function ({ data }), validated the same way. */
function validated<I, R>(parse: (d: unknown) => I, run: (input: { data: I }) => Promise<R>) {
  return (input: { data: I }) => run({ data: parse(input.data) });
}

function toCard(r: any, fallback?: MediaKind): MediaCardData | null {
  const kind: MediaKind = r.media_type === "tv" || r.media_type === "movie" ? r.media_type : (fallback ?? "movie");
  if (r.media_type === "person") return null;
  return {
    id: r.id,
    kind,
    title: r.title ?? r.name ?? "Untitled",
    poster: r.poster_path ? `${IMG}w342${r.poster_path}` : null,
    backdrop: r.backdrop_path ? `${IMG}w780${r.backdrop_path}` : null,
    year: (r.release_date ?? r.first_air_date ?? "").slice(0, 4),
    rating: Math.round((r.vote_average ?? 0) * 10) / 10,
    overview: r.overview ?? "",
    popularity: r.popularity ?? 0,
    genreIds: r.genre_ids ?? (r.genres ?? []).map((genre: { id: number }) => genre.id),
  };
}
const cards = (list: any[], k?: MediaKind) =>
  list.map((r) => toCard(r, k)).filter((x): x is MediaCardData => !!x);

const lugandaTmdbCache = new TtlCache<MediaCardData | null>(600_000, 1500);

async function resolveOneLuganda(entry: LugandaMovie): Promise<MediaCardData | null> {
  const key = catalogKey(entry);
  const cached = lugandaTmdbCache.get(key);
  if (cached !== undefined) {
    return cached ? { ...cached, lugandaVj: entry.vj } : null;
  }
  const query = cleanLugandaTitle(entry.title);
  if (!query) return null;
  try {
    let res = await tmdb("/search/movie", {
      query,
      year: String(entry.year),
      include_adult: "false",
    });
    let hits: any[] = res.results ?? [];
    if (hits.length === 0) {
      res = await tmdb("/search/movie", { query, include_adult: "false" });
      hits = (res.results ?? []).filter((h: any) => {
        const y = Number.parseInt((h.release_date ?? "").slice(0, 4), 10);
        return !Number.isFinite(y) || Math.abs(y - entry.year) <= 2;
      });
    }
    const best =
      hits.find((h) => h.backdrop_path) ?? hits.find((h) => h.poster_path) ?? hits[0] ?? null;
    const card = best ? toCard(best, "movie") : null;
    lugandaTmdbCache.set(key, card);
    return card ? { ...card, lugandaVj: entry.vj } : null;
  } catch {
    return null;
  }
}

/** Browsing cards need no upstream metadata; keep each VJ release separate. */
function localCard(entry: LugandaMovie): MediaCardData {
  return {
    id: localMovieId(entry), kind: "movie", title: cleanLugandaTitle(entry.title),
    year: String(entry.year), poster: entry.thumbnail ?? null, backdrop: entry.thumbnail ?? null,
    rating: 0, overview: "", lugandaVj: entry.vj, genreIds: entry.genreIds ?? [],
  };
}

async function resolveLugandaBatch(entries: LugandaMovie[]): Promise<MediaCardData[]> {
  return dedupeAppend([], entries.map(localCard));
}

/** Popularity-led order with seeded jitter, so big titles lead but shelves rotate. */
export function rankByPopularity<T extends { popularity?: number; rating: number }>(items: T[], seed: number): T[] {
  const rand = seededRandom(seed);
  return items
    .map((item) => ({ item, score: Math.log1p(item.popularity ?? 0) + item.rating / 10 + rand() * 1.5 }))
    .sort((a, b) => b.score - a.score)
    .map(({ item }) => item);
}

type HomeData = { hero: MediaCardData | null; heroTrailer: string | null; rows: { title: string; items: MediaCardData[] }[]; vjs: ReturnType<typeof listVjs> };
const homeCache = new TtlCache<HomeData>(600_000, 2);

async function buildHome(): Promise<HomeData> {
  const seed = rotationSeed();
  const cached = homeCache.get(String(seed));
  if (cached) return cached;
  const vjs = listVjs();
  const featured = await resolveLugandaBatch(getFeaturedLugandaCatalog(14, seed));
  const vjRows = await Promise.all(vjs.slice(0, PRIORITY_VJ_SHELVES).map(async (vj) => ({
    title: vj.name, items: await resolveLugandaBatch(getRotatingVjPicks(vj.name, 12, seed)),
  })));
  const genreRows = await Promise.all(GENRES.map(async ([name, genreId]) => ({
    title: `Translated ${name}`,
    items: await resolveLugandaBatch(getGenreCatalog(genreId, 0, 12).items),
  })));
  const rows = [{ title: "Luganda Translated", items: featured }, ...vjRows, ...genreRows].filter((row) => row.items.length);
  const result = { hero: featured.find((movie) => movie.backdrop) ?? null, heroTrailer: null, rows, vjs };
  homeCache.set(String(seed), result);
  return result;
}

/** A finite homepage: four featured VJs plus bounded shelves for every local genre. */
const PRIORITY_VJ_SHELVES = 4;
function splitHomeRows(data: HomeData) {
  const keep = new Set(["Luganda Translated", ...data.vjs.slice(0, PRIORITY_VJ_SHELVES).map((vj) => vj.name)]);
  return {
    priority: data.rows.filter((row) => keep.has(row.title)),
    rest: data.rows.filter((row) => !keep.has(row.title)),
  };
}

async function buildPriorityHome(): Promise<HomeData> {
  const data = await buildHome();
  return { ...data, rows: splitHomeRows(data).priority };
}

export const getHome = (async () => buildPriorityHome());

export const getHomeMore = (async () => {
  const data = await buildHome();
  return { rows: splitHomeRows(data).rest };
});

export const getExplorePage = validated((d) => z.object({ page: z.number().int().min(1).max(500) }).parse(d), async ({ data }) => {
  const limit = FEED_PAGE_SIZE;
  const { items, hasMore } = getVjCatalog("all", (data.page - 1) * limit, limit);
  return { items: await resolveLugandaBatch(items), nextPage: hasMore && data.page < 500 ? data.page + 1 : null };
});

export const getVjMoviesPage = validated((d) =>
    z
      .object({
        vj: z.string().min(1).max(60),
        offset: z.number().int().min(0),
        limit: z.number().int().min(1).max(24).optional(),
      })
      .parse(d),
  async ({ data }) => {
    const limit = data.limit ?? 12;
    const { items: entries, hasMore, total } = getVjCatalog(data.vj, data.offset, limit);
    const items = await resolveLugandaBatch(entries);
    return {
      items,
      nextOffset: hasMore ? data.offset + limit : null,
      total,
    };
  });

export const getCategoryPage = validated((d) =>
    z
      .object({
        slug: z.string().min(1).max(80),
        page: z.number().int().min(1).max(500),
      })
      .parse(d),
  async ({ data }) => {
    const category = getCategoryBySlug(data.slug);
    if (!category) return null;
    const { source } = category;
    if (source.type === "luganda-genre") {
      const limit = FEED_PAGE_SIZE;
      const offset = (data.page - 1) * limit;
      const { items: entries, hasMore, total } = getGenreCatalog(source.genreId, offset, limit);
      const items = await resolveLugandaBatch(entries);
      return {
        slug: category.slug,
        title: category.title,
        description: category.description,
        total,
        items,
        nextPage: hasMore && data.page < 500 ? data.page + 1 : null,
      };
    }
    if (source.type === "luganda-all" || source.type === "vj") {
      const limit = FEED_PAGE_SIZE;
      const offset = (data.page - 1) * limit;
      const vjKey = source.type === "luganda-all" ? "all" : source.vj;
      const { items: entries, hasMore, total } = getVjCatalog(vjKey, offset, limit);
      const items = await resolveLugandaBatch(entries);
      return {
        slug: category.slug,
        title: category.title,
        description: category.description,
        total,
        items,
        nextPage: hasMore && data.page < 500 ? data.page + 1 : null,
      };
    }
    const r =
      source.type === "tmdb-genre"
        ? await tmdb("/discover/movie", {
            with_genres: String(source.genreId),
            sort_by: "popularity.desc",
            include_adult: "false",
            page: String(data.page),
          })
        : await tmdb(source.path, { page: String(data.page) });
    const maxPage = Math.min(r.total_pages ?? 1, 500);
    const kind = source.type === "tmdb-genre" ? "movie" : source.kind;
    return {
      slug: category.slug,
      title: category.title,
      description: category.description,
      total: typeof r.total_results === "number" ? r.total_results : null,
      items: cards(r.results ?? [], kind),
      nextPage: data.page < maxPage ? data.page + 1 : null,
    };
  });

export const searchMedia = validated((d) => z.object({ q: z.string().max(100) }).parse(d), async ({ data }) => {
    const query = data.q.trim();
    if (!query) return [] as MediaCardData[];

    // Local fuzzy matches supply corrected title/year/VJ searches that TMDB alone cannot make.
    const localMatches = searchLugandaCatalog(query, 24);
    const translated = await resolveLugandaBatch(localMatches.map(({ movie }) => movie));
    if (translated.length) return translated;
    // Only a search with no local match needs the external catalog.
    try {
      const remote = await tmdb("/search/multi", { query, include_adult: "false" });
      return splitByVj(cards(remote.results ?? []));
    } catch {
      return [];
    }
  });

function localDetail(id: number): MediaDetail {
  const entry = findLocalMovie(id);
  if (!entry) throw new Error("Movie is not in the local catalog");
  return { ...localCard(entry), genres: [], runtime: "", tagline: "", trailerKey: null, cast: [], similar: [] };
}

/** Instant local-only detail (no TMDB), so local movie pages open without waiting on metadata. */
export const getLocalDetail = validated((d) => z.object({ id: z.number().int().max(-1) }).parse(d), async ({ data }) => localDetail(data.id));

export const getDetail = validated((d) => z.object({ kind: z.enum(["movie", "tv"]), id: z.number().int().refine((id) => id !== 0) }).parse(d), async ({ data }): Promise<MediaDetail> => {
    if (data.id < 0) {
      if (data.kind !== "movie") throw new Error("Movie is not in the local catalog");
      const fallback = localDetail(data.id);
      const entry = findLocalMovie(data.id)!;
      const base = localCard(entry);
      // JSON identity and verified streams stay authoritative, even if TMDB disagrees.
      const matched = await resolveOneLuganda(entry);
      if (!matched) return fallback;
      try {
        const detail = await getDetail({ data: { kind: "movie", id: matched.id } });
        return { ...detail, ...base, poster: base.poster ?? detail.poster, backdrop: base.backdrop ?? detail.backdrop,
          rating: detail.rating, overview: detail.overview, genreIds: detail.genreIds ?? [] };
      } catch {
        return fallback;
      }
    }
    const r = await tmdb(`/${data.kind}/${data.id}`, { append_to_response: "videos,credits,similar" });
    const base = toCard(r, data.kind);
    if (!base) throw new Error("Movie or series is unavailable");
    const vids: any[] = r.videos?.results ?? [];
    const trailer =
      vids.find((v) => v.site === "YouTube" && v.type === "Trailer" && v.official) ??
      vids.find((v) => v.site === "YouTube" && v.type === "Trailer") ??
      vids.find((v) => v.site === "YouTube");
    const mins = r.runtime ?? r.episode_run_time?.[0];
    return {
      ...base,
      genres: (r.genres ?? []).map((g: any) => g.name),
      runtime: data.kind === "tv" ? `${r.number_of_seasons ?? 0} seasons` : mins ? `${Math.floor(mins / 60)}h ${mins % 60}m` : "",
      tagline: r.tagline ?? "",
      trailerKey: trailer?.key ?? null,
      cast: (r.credits?.cast ?? []).slice(0, 12).map((c: any) => ({
        name: c.name,
        character: c.character ?? "",
        photo: c.profile_path ? `${IMG}w185${c.profile_path}` : null,
      })),
      similar: cards(r.similar?.results ?? [], data.kind).slice(0, 12),
    };
  });
