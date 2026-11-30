import { freshflixHead } from "@/lib/freshflix/page-meta";
import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { getDetail, getLocalDetail } from "@/lib/freshflix/movie-api";
import { DetailPage } from "@/components/freshflix/DetailPage";
import { homeQuery } from "@/lib/freshflix/home-query";
import { jsonLd, movieSeo } from "@/lib/freshflix/seo";

const q = (id: string) =>
  queryOptions({
    queryKey: ["movie", id],
    queryFn: () => getDetail({ data: { kind: "movie", id: Number(id) } }),
    staleTime: 600_000,
  });
// Local releases (negative IDs) open from the bundled catalog; TMDB enrichment follows in the background.
const localQ = (id: string) =>
  queryOptions({
    queryKey: ["movie-local", id],
    queryFn: () => getLocalDetail({ data: { id: Number(id) } }),
    staleTime: Infinity,
  });
const isLocal = (id: string) => Number(id) < 0;

export const Route = createFileRoute("/freshflix/movie/$id")({
  staticData: { sitemap: false },
  validateSearch: (s: Record<string, unknown>): { vj?: string } => typeof s["vj"] === "string" ? { vj: s["vj"] } : {},
  loader: ({ context, params }) => {
    if (!isLocal(params.id)) return context.queryClient.ensureQueryData(q(params.id));
    // Use enrichment already in cache (e.g. Back navigation), otherwise don't block on it.
    const cached = context.queryClient.getQueryData(q(params.id).queryKey);
    return cached ?? context.queryClient.ensureQueryData(localQ(params.id));
  },
  head: ({ loaderData, params }) => {
    const seo = loaderData ? movieSeo(loaderData) : null;
    const t = seo?.title ?? "Movie — FRESHFLIX";
    const desc = seo?.description ?? "Details, cast and trailer on FRESHFLIX.";
    const url = `/freshflix/movie/${params.id}`;
    return { ...freshflixHead({ path: url, title: t, description: desc, type: 'video.movie', image: loaderData?.backdrop ?? null }),
      scripts: seo ? [{ type: 'application/ld+json', children: jsonLd(seo.schema) }] : [] };

  },
  component: Page,
  errorComponent: () => (
    <div className="p-24 text-center text-muted-foreground">
      It's not yet available. Try again later.
    </div>
  ),
  notFoundComponent: () => (
    <div className="p-24 text-center text-muted-foreground">
      It's not yet available. Try again later.
    </div>
  ),
});

function Page() {
  const { id } = Route.useParams();
  const { vj } = Route.useSearch();
  const navigate = Route.useNavigate();
  const local = isLocal(id);
  const { data: base } = useSuspenseQuery(local ? localQ(id) : q(id));
  const { data: enriched } = useQuery({ ...q(id), enabled: local });
  const data = local ? (enriched ?? base) : base;
  const { data: home } = useQuery(homeQuery);
  return <DetailPage d={data} rows={home?.rows ?? []} {...(vj ? { selectedVj: vj } : {})}
    onVjChange={(next) => { void navigate({ search: (prev) => ({ ...prev, vj: next }), replace: true, resetScroll: false }); }} />;
}
