import { BipostApp } from "@/components/BipostApp";
import { getBoardSnapshot, getChatSnapshot } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [board, chat] = await Promise.all([
    getBoardSnapshot({ sort: "newest" }),
    getChatSnapshot(),
  ]);

  return (
    <BipostApp
      initialPosts={board.posts}
      initialHashtags={board.hashtags}
      initialChat={chat.messages}
      initialOnlineCount={Math.max(board.onlineCount, chat.onlineCount)}
    />
  );
}
