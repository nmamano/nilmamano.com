import { commentsApi } from "../../../../lib/comments-server";

export const dynamic = "force-dynamic";

export const POST = (req: Request) => commentsApi.logout(req);
