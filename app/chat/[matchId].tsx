import { Stack, useLocalSearchParams } from 'expo-router';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  doc,
  getDoc,
} from 'firebase/firestore';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { auth, db } from '../../firebaseConfig';

type ChatMessage = {
  id: string;
  text: string;
  senderId: string;
  createdAt?: { seconds: number };
  isRead?: boolean;
};

export default function ChatScreen() {
  const { matchId, partnerName } = useLocalSearchParams<{
    matchId: string;
    partnerName?: string;
  }>();

  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [partnerData, setPartnerData] = useState<any>(null);
  const [myData, setMyData] = useState<any>(null);
  const listRef = useRef<FlatList>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        // 自分の名前を取得
        const myDoc = await getDoc(doc(db, 'users', currentUser.uid));
        if (myDoc.exists()) setMyData(myDoc.data());
        
        // 相手のデータを取得
        if (matchId) {
          const matchDoc = await getDoc(doc(db, 'matches', matchId));
          if (matchDoc.exists()) {
            const partnerUid = matchDoc.data().members.find((id: string) => id !== currentUser.uid);
            if (partnerUid) {
              const pDoc = await getDoc(doc(db, 'users', partnerUid));
              if (pDoc.exists()) setPartnerData(pDoc.data());
            }
          }
        }
      } else {
        setLoading(false);
      }
    });
    return unsubscribe;
  }, [matchId]);

  useEffect(() => {
    if (!user || !matchId) return;

    const messagesRef = collection(db, 'matches', matchId, 'messages');
    const q = query(messagesRef, orderBy('createdAt', 'asc'));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })) as ChatMessage[];
        setMessages(list);
        setLoading(false);

        // 相手から送られてきた未読メッセージを既読（isRead: true）に更新
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data();
          if (data.senderId !== user.uid && !data.isRead) {
            updateDoc(docSnap.ref, { isRead: true }).catch((err) => {
              console.error('Failed to update isRead:', err);
            });
          }
        });
      },
      (error) => {
        console.error('Messages listener error:', error);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [user, matchId]);

  const sendMessage = async () => {
    const text = inputText.trim();
    if (!text || !user || !matchId || sending) return;

    setSending(true);
    setInputText('');
    try {
      await addDoc(collection(db, 'matches', matchId, 'messages'), {
        text,
        senderId: user.uid,
        createdAt: serverTimestamp(),
        isRead: false,
      });
      await updateDoc(doc(db, 'matches', matchId), {
        lastMessage: text,
        lastMessageAt: serverTimestamp(),
      });

      // 相手へのプッシュ通知
      if (partnerData?.pushToken) {
        sendPushNotification(partnerData.pushToken, myData?.name || '誰か', text);
      } else {
        // シミュレータなどで相手のトークンがない場合にローカル通知をシミュレート
        sendPushNotification(null, myData?.name || '誰か', text);
      }
    } catch (error) {
      console.error('Send message error:', error);
      setInputText(text);
    } finally {
      setSending(false);
    }
  };

  const sendPushNotification = async (expoPushToken: string | null, senderName: string, text: string) => {
    const title = `💬 ${senderName}さんからのメッセージ`;
    const body = text;

    if (!expoPushToken || Platform.OS === 'web' || !Device.isDevice) {
      if (Platform.OS === 'web') {
        alert(`🔔 通知: ${title}\n${body}`);
        return;
      }
      console.log('シミュレータ環境/トークン無効のため、ローカル通知を送信します。');
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: 'default',
          data: { screen: 'chat', matchId: matchId },
        },
        trigger: null,
      });
      return;
    }

    const message = {
      to: expoPushToken,
      sound: 'default',
      title,
      body,
      data: { screen: 'chat', matchId: matchId },
    };

    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    });
  };

  const renderMessage = ({ item }: { item: ChatMessage }) => {
    const isMine = item.senderId === user?.uid;
    return (
      <View style={[styles.messageRow, isMine ? styles.messageRowMine : styles.messageRowOther]}>
        {isMine && (
          <View style={styles.messageStatus}>
            {item.isRead && <Text style={styles.readText}>既読</Text>}
          </View>
        )}
        <View style={[styles.bubble, isMine ? styles.bubbleMine : styles.bubbleOther]}>
          <Text style={[styles.messageText, isMine && styles.messageTextMine]}>{item.text}</Text>
        </View>
      </View>
    );
  };

  if (!user) {
    return (
      <View style={styles.centered}>
        <Text style={styles.hintText}>ログインしてください。</Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: partnerName ? `${partnerName}さん` : 'チャット',
          headerStyle: { backgroundColor: '#fff' },
          headerTintColor: '#ff4b67',
          headerTitleStyle: { fontWeight: 'bold' },
        }}
      />
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}>
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color="#ff4b67" />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={styles.messageList}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
            ListEmptyComponent={
              <Text style={styles.emptyText}>メッセージを送って会話を始めましょう！</Text>
            }
          />
        )}
        <View style={styles.inputBar}>
          <TextInput
            style={styles.input}
            value={inputText}
            onChangeText={setInputText}
            placeholder="メッセージを入力..."
            placeholderTextColor="#aaa"
            multiline
            maxLength={500}
          />
          <TouchableOpacity
            style={[styles.sendButton, (!inputText.trim() || sending) && styles.sendButtonDisabled]}
            onPress={sendMessage}
            disabled={!inputText.trim() || sending}>
            <Text style={styles.sendButtonText}>{sending ? '...' : '送信'}</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8f9fa' },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  hintText: { color: '#888', fontSize: 16 },
  messageList: { padding: 16, paddingBottom: 8, flexGrow: 1 },
  emptyText: { textAlign: 'center', color: '#999', marginTop: 40, fontSize: 15 },
  messageRow: { marginBottom: 10, flexDirection: 'row', alignItems: 'flex-end' },
  messageRowMine: { justifyContent: 'flex-end' },
  messageRowOther: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '78%', paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18 },
  messageStatus: { marginRight: 6, marginBottom: 2 },
  readText: { fontSize: 11, color: '#888' },
  bubbleMine: { backgroundColor: '#ff4b67', borderBottomRightRadius: 4 },
  bubbleOther: { backgroundColor: '#fff', borderBottomLeftRadius: 4, elevation: 1, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 3 },
  messageText: { fontSize: 16, color: '#333', lineHeight: 22 },
  messageTextMine: { color: '#fff' },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 12,
    paddingBottom: Platform.OS === 'ios' ? 24 : 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#eee',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 100,
    backgroundColor: '#f1f3f5',
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
    color: '#333',
  },
  sendButton: {
    backgroundColor: '#ff4b67',
    borderRadius: 22,
    paddingHorizontal: 18,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendButtonDisabled: { backgroundColor: '#ffb3bc' },
  sendButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
});
