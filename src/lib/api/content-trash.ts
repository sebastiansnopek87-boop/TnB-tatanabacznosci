import { supabase } from "@/integrations/supabase/client";
import { libraryError } from "@/lib/library-files";

export type ContentKind="pages"|"podcast"|"meetings";
export type BinEntry={id:string;title:string;deleted_at:string};
export async function contentBin(kind:ContentKind,id?:string,restore=false):Promise<BinEntry[]> {
  const {data,error}=await supabase.functions.invoke("tnb-library-admin",{body:{action:"adminContentBin",data:{kind,id,restore}}});
  if(error)throw await libraryError(error);
  if(id&&data?.ok===true)return [];
  if(!id&&Array.isArray(data)&&data.every(row=>typeof row?.id==="string"&&typeof row.title==="string"&&typeof row.deleted_at==="string"))return data;
  throw new Error("Nie udało się potwierdzić stanu kosza.");
}
