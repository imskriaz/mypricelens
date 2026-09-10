"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { GenericProductCard } from "@/lib/generic-product";
import { GenericProductRow } from "./generic-product-row";

type Props = { country: { slug: string; currencySymbol: string }; initialIds: string[]; initialPage: number; totalPages: number; queryString: string; previousPageUrl: string | null; nextPageUrl: string | null };
type Response = { items: GenericProductCard[]; total: number; page: number; perPage: number };

export function InfiniteGenericProductList({ country, initialIds, initialPage, totalPages, queryString, previousPageUrl, nextPageUrl }: Props) {
  const [pages,setPages]=useState<GenericProductCard[][]>([]); const [lastPage,setLastPage]=useState(initialPage);
  const [knownTotalPages,setKnownTotalPages]=useState(totalPages); const [loading,setLoading]=useState(false); const [error,setError]=useState<string|null>(null);
  const busy=useRef(false); const request=useRef<AbortController|null>(null); const sentinel=useRef<HTMLDivElement>(null); const hasMore=lastPage<knownTotalPages;
  const loadMore=useCallback(async()=>{ if(busy.current||!hasMore)return; busy.current=true; const target=lastPage+1; const controller=new AbortController(); request.current?.abort(); request.current=controller; setLoading(true);setError(null);
    try{const params=new URLSearchParams(queryString);params.set("country",country.slug);params.set("page",String(target));const response=await fetch(`/api/catalog/generic-products?${params}`,{cache:"no-store",signal:controller.signal});if(!response.ok)throw new Error(`Request returned ${response.status}`);const result=await response.json() as Response;const seen=new Set(initialIds);for(const p of pages)for(const i of p)seen.add(i.id);setPages(current=>[...current,result.items.filter(i=>!seen.has(i.id))]);setLastPage(result.page);setKnownTotalPages(Math.max(1,Math.ceil(result.total/result.perPage)));}
    catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Could not load more groups");}finally{if(!controller.signal.aborted)setLoading(false);busy.current=false;}},[country.slug,hasMore,initialIds,lastPage,pages,queryString]);
  useEffect(()=>()=>request.current?.abort(),[]); useEffect(()=>{const node=sentinel.current;if(!node||!hasMore||loading||error)return;const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting))void loadMore();},{rootMargin:"320px 0px"});observer.observe(node);return()=>observer.disconnect();},[error,hasMore,loadMore,loading]);
  if(totalPages<=1)return null;
  return <><div className="space-y-1.5">{pages.flat().map(item=><GenericProductRow key={item.id} item={item} country={country}/>)}</div><div ref={sentinel} aria-hidden/><nav className="flex flex-wrap items-center justify-center gap-2 pt-2" aria-label="Generic product loading">{previousPageUrl?<Link href={previousPageUrl} className="flex h-9 items-center gap-1 rounded-full border px-3"><ChevronLeft className="size-4"/>Previous page</Link>:null}{hasMore?<button type="button" onClick={()=>void loadMore()} disabled={loading} className="flex h-9 items-center gap-1 rounded-full border px-4">{loading?<Loader2 className="size-4 animate-spin"/>:<ChevronRight className="size-4"/>}{loading?"Loading…":"Load more"}</button>:null}<span className="text-xs text-muted-foreground">Page {lastPage} / {knownTotalPages}</span></nav>{error?<p className="text-center text-xs text-destructive">{error}</p>:null}{nextPageUrl?<noscript><p className="text-center"><a href={nextPageUrl}>Next page</a></p></noscript>:null}</>;
}

