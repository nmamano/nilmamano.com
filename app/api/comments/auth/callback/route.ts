import { commentsApi } from "../../../../lib/comments-server";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => commentsApi.callback(req);
