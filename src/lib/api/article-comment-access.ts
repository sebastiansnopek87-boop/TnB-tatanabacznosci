import { supabase } from "@/integrations/supabase/client";

export function commentAccess(userId: string | null) {
  return {
    queryKey: ["article-comment-access", userId],
    enabled: !!userId,
    refetchInterval: 60000,
    queryFn: async () => {
      if (!userId) throw new Error("Zaloguj się.");
      const { data, error } = await supabase.rpc("article_comment_access", { target_id: userId }).single();
      if (error || !data) throw new Error("Nie udało się sprawdzić dostępu do komentarzy.");
      return data;
    },
  };
}

export async function setCommentApproval(userId: string, approve: boolean) {
  const { error } = await supabase.rpc("set_article_comment_approval", { target_id: userId, allow_comments: approve });
  if (error) throw new Error("Nie udało się zmienić zgody na komentowanie.");
}
