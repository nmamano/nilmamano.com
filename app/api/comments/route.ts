import { commentsApi } from "../../lib/comments-server";

export const dynamic = "force-dynamic";

export const GET = (req: Request) => commentsApi.list(req);
export const POST = (req: Request) => commentsApi.create(req);
