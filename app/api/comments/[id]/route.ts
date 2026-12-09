import { commentsApi } from "../../../lib/comments-server";

export const dynamic = "force-dynamic";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return commentsApi.remove(req, (await params).id);
}
