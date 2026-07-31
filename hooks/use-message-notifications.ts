import * as Notifications from 'expo-notifications';
import { usePathname } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useRef } from 'react';

import { auth, db } from '../firebaseConfig';

/**
 * ログイン中、相手からの新着メッセージをリアルタイムに検知してローカル通知を出す。
 *
 * リモートプッシュが無効な Expo Go でも動作する（アプリ起動中に限る）。
 * matches ドキュメントの lastMessageAt / lastMessageSenderId の変化を監視し、
 * 「自分以外が送った新着」かつ「そのチャットを開いていない」場合のみ通知する。
 */
export function useMessageNotifications() {
  const pathname = usePathname();
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    let unsubscribeMatches: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      unsubscribeMatches?.();
      unsubscribeMatches = null;

      if (!user) {
        return;
      }

      const lastSeen = new Map<string, number>();
      let initialized = false;

      const matchesQuery = query(
        collection(db, 'matches'),
        where('members', 'array-contains', user.uid)
      );

      unsubscribeMatches = onSnapshot(matchesQuery, (snapshot) => {
        snapshot.docChanges().forEach((change) => {
          if (change.type === 'removed') {
            return;
          }

          const matchId = change.doc.id;
          const data = change.doc.data();
          const at = data.lastMessageAt?.toMillis?.() ?? 0;
          const previous = lastSeen.get(matchId) ?? 0;

          lastSeen.set(matchId, at);

          // 初回スナップショット（既存メッセージ）は通知しない
          if (!initialized) {
            return;
          }

          // 新着でない場合は通知しない
          if (!at || at <= previous) {
            return;
          }

          // 自分が送ったメッセージは通知しない
          if (
            !data.lastMessageSenderId ||
            data.lastMessageSenderId === user.uid
          ) {
            return;
          }

          // 今まさにそのチャットを開いている場合は通知しない
          if (pathnameRef.current === `/chat/${matchId}`) {
            return;
          }

          Notifications.scheduleNotificationAsync({
            content: {
              title: '💬 新しいメッセージ',
              body: data.lastMessage ?? '',
              sound: 'default',
              data: { screen: 'chat', matchId },
            },
            trigger: null,
          }).catch((error) => {
            console.error('メッセージ通知エラー:', error);
          });
        });

        initialized = true;
      });
    });

    return () => {
      unsubscribeAuth();
      unsubscribeMatches?.();
    };
  }, []);
}
