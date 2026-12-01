import { SaleBlink } from "@/components/SaleBlink";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const query = new URLSearchParams(
    ["merchant", "saleId", "amount", "exp", "token"].flatMap((k) =>
      typeof sp[k] === "string" ? [[k, sp[k] as string]] : [],
    ),
  ).toString();
  return <SaleBlink key={query} query={query} />;
}
