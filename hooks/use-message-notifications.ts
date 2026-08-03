import * as Notifications from 'expo-notifications';
import { usePathname } from 'expo-router';
import { onAuthStateChanged } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

import { auth, db } from '../firebaseConfig';

/**
 * web のブラウザ通知APIを安全に取得する（型・環境差を吸収）。
 * ネイティブや未対応環境では undefined を返す。
 */
function getWebNotification(): any {
  if (Platform.OS !== 'web') {
    return undefined;
  }
  if (typeof globalThis === 'undefined') {
    return undefined;
  }
  return (globalThis as any).Notification;
}

/**
 * プラットフォームに応じてローカル通知を表示する。
 * - ネイティブ: expo-notifications
 * - web: ブラウザの Web Notifications API（expo-notifications は web 非対応のため）
 */
function showLocalNotification(
  title: string,
  body: string,
  data: Record<string, unknown>
) {
  if (Platform.OS === 'web') {
    const WebNotification = getWebNotification();
    if (WebNotification && WebNotification.permission === 'granted') {
      try {
        // eslint-disable-next-line no-new
        new WebNotification(title, { body });
      } catch {
        // 一部ブラウザは Service Worker 経由のみ許可。ここでは黙って無視。
      }
    }
    return;
  }

  Notifications.scheduleNotificationAsync({
    content: { title, body, sound: 'default', data },
    trigger: null,
  }).catch((error) => {
    console.error('メッセージ通知エラー:', error);
  });
}

/**
 * ログイン中、相手からの新着メッセージをリアルタイムに検知してローカル通知を出す。
 *
 * リモートプッシュが無効な Expo Go でも、web でも動作する（いずれもアプリ/タブを開いている間）。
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

      // web は初回ログイン時にブラウザ通知の許可を求める
      const WebNotification = getWebNotification();
      if (WebNotification && WebNotification.permission === 'default') {
        WebNotification.requestPermission?.();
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

          showLocalNotification(
            '💬 新しいメッセージ',
            data.lastMessage ?? '',
            { screen: 'chat', matchId }
          );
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
