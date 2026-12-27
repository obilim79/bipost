import { BipostApp } from "@/components/BipostApp";
import { getServerSession } from "@/lib/auth";
import { getBoardSnapshot, getChatSnapshot } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const session = await getServerSession();
  const isAdmin = Boolean(session?.isAdmin);
  const actorId = session?.uid;

  const [board, chat] = await Promise.all([
    getBoardSnapshot({
      actorId,
      sessionUserId: session?.uid,
      isAdmin,
      sort: "newest",
    }),
    getChatSnapshot(actorId, isAdmin),
  ]);

  return (
    <BipostApp
      initialPosts={board.posts}
      initialHashtags={board.hashtags}
      initialChat={chat.messages}
      initialOnlineCount={Math.max(board.onlineCount, chat.onlineCount)}
      initialUser={session}
      initialStorageMode={board.storageMode}
    />
  );
}
