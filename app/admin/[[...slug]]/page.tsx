import AdminApp from "../ui/AdminApp";

type Params = { params: Promise<{ slug?: string[] }> };

export default async function AdminRoute({ params }: Params) {
  const { slug } = await params;
  return <AdminApp segments={(slug ?? []).map(decodeURIComponent)} />;
}
