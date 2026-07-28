import * as Device from 'expo-device';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { Stack, useLocalSearchParams } from 'expo-router';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { auth, db } from '../../firebaseConfig';

const DEFAULT_IMAGE =
  'https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png';

type ChatMessage = {
  id: string;
  text: string;
  senderId: string;
  createdAt?: {
    seconds: number;
  };
  isRead?: boolean;
  imageData?: string;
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

  const listRef = useRef<FlatList<ChatMessage>>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);

      if (!currentUser) {
        setLoading(false);
        return;
      }

      try {
        // 自分のプロフィール情報を取得
        const myDoc = await getDoc(doc(db, 'users', currentUser.uid));

        if (myDoc.exists()) {
          setMyData(myDoc.data());
        }

        // matchesから相手のUIDを取得
        if (matchId) {
          const matchDoc = await getDoc(doc(db, 'matches', matchId));

          if (matchDoc.exists()) {
            const members = matchDoc.data().members as string[];

            const partnerUid = members.find(
              (id) => id !== currentUser.uid
            );

            if (partnerUid) {
              const partnerDoc = await getDoc(
                doc(db, 'users', partnerUid)
              );

              if (partnerDoc.exists()) {
                setPartnerData(partnerDoc.data());
              }
            }
          }
        }
      } catch (error) {
        console.error('ユーザー情報取得エラー:', error);
        setLoading(false);
      }
    });

    return unsubscribe;
  }, [matchId]);

  useEffect(() => {
    if (!user || !matchId) {
      return;
    }

    const messagesRef = collection(
      db,
      'matches',
      matchId,
      'messages'
    );

    const messagesQuery = query(
      messagesRef,
      orderBy('createdAt', 'asc')
    );

    const unsubscribe = onSnapshot(
      messagesQuery,
      (snapshot) => {
        const messageList = snapshot.docs.map((messageDoc) => ({
          id: messageDoc.id,
          ...messageDoc.data(),
        })) as ChatMessage[];

        setMessages(messageList);
        setLoading(false);

        // 相手から届いた未読メッセージを既読にする
        snapshot.docs.forEach((messageDoc) => {
          const data = messageDoc.data();

          if (
            data.senderId !== user.uid &&
            !data.isRead
          ) {
            updateDoc(messageDoc.ref, {
              isRead: true,
            }).catch((error) => {
              console.error('既読更新エラー:', error);
            });
          }
        });
      },
      (error) => {
        console.error('メッセージ取得エラー:', error);
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [user, matchId]);

  const sendMessage = async () => {
    const text = inputText.trim();

    if (!text || !user || !matchId || sending) {
      return;
    }

    setSending(true);
    setInputText('');

    try {
      await addDoc(
        collection(db, 'matches', matchId, 'messages'),
        {
          text,
          senderId: user.uid,
          createdAt: serverTimestamp(),
          isRead: false,
        }
      );

      await updateDoc(doc(db, 'matches', matchId), {
        lastMessage: text,
        lastMessageAt: serverTimestamp(),
      });

      await sendPushNotification(
        partnerData?.pushToken || null,
        myData?.name || '誰か',
        text
      );
    } catch (error) {
      console.error('メッセージ送信エラー:', error);

      // 送信失敗時に入力内容を戻す
      setInputText(text);

      Alert.alert(
        'エラー',
        'メッセージを送信できませんでした。'
      );
    } finally {
      setSending(false);
    }
  };

  const sendImageMessage = async () => {
  if (!user || !matchId || sending) {
    return;
  }

  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],

      // 切り抜かず元画像を選択
      allowsEditing: false,

      // ここではBase64化しない
      base64: false,
    });

    if (result.canceled) {
      return;
    }

    const asset = result.assets[0];

    setSending(true);

    /*
     * iPhone写真は解像度が高いため、
     * 長辺が1200px程度になるように縮小する。
     */
    const isLandscape = asset.width >= asset.height;

    const resizeAction = isLandscape
      ? { resize: { width: 1200 } }
      : { resize: { height: 1200 } };

    const manipulatedImage =
      await ImageManipulator.manipulateAsync(
        asset.uri,
        [resizeAction],
        {
          compress: 0.4,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        }
      );

    if (!manipulatedImage.base64) {
      Alert.alert(
        'エラー',
        '画像データを変換できませんでした。'
      );
      return;
    }

    const imageData =
      `data:image/jpeg;base64,${manipulatedImage.base64}`;

    /*
     * Firestoreは1ドキュメント1MiBまで。
     * ほかのフィールド分も考慮して700KB程度に制限する。
     */
    const MAX_IMAGE_LENGTH = 700000;

    if (imageData.length > MAX_IMAGE_LENGTH) {
      Alert.alert(
        '画像サイズが大きすぎます',
        '画像をさらに圧縮できませんでした。別の画像を選択してください。'
      );
      return;
    }

    await addDoc(
      collection(db, 'matches', matchId, 'messages'),
      {
        text: '',
        imageData,
        senderId: user.uid,
        createdAt: serverTimestamp(),
        isRead: false,
      }
    );

    await updateDoc(doc(db, 'matches', matchId), {
      lastMessage: '📷 写真',
      lastMessageAt: serverTimestamp(),
    });

    await sendPushNotification(
      partnerData?.pushToken || null,
      myData?.name || '誰か',
      '写真が届きました'
    );
  } catch (error) {
    console.error('画像送信エラー:', error);

    Alert.alert(
      'エラー',
      '画像を送信できませんでした。'
    );
  } finally {
    setSending(false);
  }
};

  const sendPushNotification = async (
    expoPushToken: string | null,
    senderName: string,
    text: string
  ) => {
    const title =
      `💬 ${senderName}さんからのメッセージ`;

    const body = text;

    if (
      !expoPushToken ||
      Platform.OS === 'web' ||
      !Device.isDevice
    ) {
      if (Platform.OS === 'web') {
        alert(`🔔 通知: ${title}\n${body}`);
        return;
      }

      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          sound: 'default',
          data: {
            screen: 'chat',
            matchId,
          },
        },
        trigger: null,
      });

      return;
    }

    await fetch(
      'https://exp.host/--/api/v2/push/send',
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          to: expoPushToken,
          sound: 'default',
          title,
          body,
          data: {
            screen: 'chat',
            matchId,
          },
        }),
      }
    );
  };

  const renderMessage = ({
    item,
  }: {
    item: ChatMessage;
  }) => {
    const isMine = item.senderId === user?.uid;

    return (
      <View
        style={[
          styles.messageRow,
          isMine
            ? styles.messageRowMine
            : styles.messageRowOther,
        ]}
      >
        {/* 相手のメッセージ横にアイコンを表示 */}
        {!isMine && (
          <Image
            source={{
              uri:
                partnerData?.photoURL ||
                DEFAULT_IMAGE,
            }}
            style={styles.messageAvatar}
          />
        )}

        {/* 自分のメッセージには既読を表示 */}
        {isMine && (
          <View style={styles.messageStatus}>
            {item.isRead && (
              <Text style={styles.readText}>
                既読
              </Text>
            )}
          </View>
        )}

        <View
          style={[
            styles.bubble,
            isMine
              ? styles.bubbleMine
              : styles.bubbleOther,
            item.imageData &&
              styles.imageBubble,
          ]}
        >
          {item.imageData ? (
            <Image
              source={{
                uri: item.imageData,
              }}
              style={styles.messageImage}

              // 写真の縦横比を保ち、全体を表示する
              resizeMode="contain"
            />
          ) : (
            <Text
              style={[
                styles.messageText,
                isMine &&
                  styles.messageTextMine,
              ]}
            >
              {item.text}
            </Text>
          )}
        </View>
      </View>
    );
  };

  if (!user) {
    return (
      <View style={styles.centered}>
        <Text style={styles.hintText}>
          ログインしてください。
        </Text>
      </View>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          title: partnerName
            ? `${partnerName}さん`
            : 'チャット',
          headerStyle: {
            backgroundColor: '#fff',
          },
          headerTintColor: '#ff4b67',
          headerTitleStyle: {
            fontWeight: 'bold',
          },
        }}
      />

      <KeyboardAvoidingView
        style={styles.container}
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : undefined
        }
        keyboardVerticalOffset={
          Platform.OS === 'ios'
            ? 90
            : 0
        }
      >
        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator
              size="large"
              color="#ff4b67"
            />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            renderItem={renderMessage}
            contentContainerStyle={
              styles.messageList
            }
            onContentSizeChange={() =>
              listRef.current?.scrollToEnd({
                animated: true,
              })
            }
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                メッセージを送って会話を始めましょう！
              </Text>
            }
          />
        )}

        <View style={styles.inputBar}>
          {/* 写真送信ボタン */}
          <TouchableOpacity
            style={styles.imageButton}
            onPress={sendImageMessage}
            disabled={sending}
          >
            <Text style={styles.imageButtonText}>
              📷
            </Text>
          </TouchableOpacity>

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
            style={[
              styles.sendButton,
              (!inputText.trim() ||
                sending) &&
                styles.sendButtonDisabled,
            ]}
            onPress={sendMessage}
            disabled={
              !inputText.trim() ||
              sending
            }
          >
            <Text style={styles.sendButtonText}>
              {sending ? '...' : '送信'}
            </Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f9fa',
  },

  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },

  hintText: {
    color: '#888',
    fontSize: 16,
  },

  messageList: {
    padding: 16,
    paddingBottom: 8,
    flexGrow: 1,
  },

  emptyText: {
    textAlign: 'center',
    color: '#999',
    marginTop: 40,
    fontSize: 15,
  },

  messageRow: {
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },

  messageRowMine: {
    justifyContent: 'flex-end',
  },

  messageRowOther: {
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
  },

  messageAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#eee',
    marginRight: 8,
  },

  bubble: {
    maxWidth: '78%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 18,
  },

  imageBubble: {
    paddingHorizontal: 4,
    paddingVertical: 4,
  },

  messageStatus: {
    marginRight: 6,
    marginBottom: 2,
  },

  readText: {
    fontSize: 11,
    color: '#888',
  },

  bubbleMine: {
    backgroundColor: '#ff4b67',
    borderBottomRightRadius: 4,
  },

  bubbleOther: {
    backgroundColor: '#fff',
    borderBottomLeftRadius: 4,
    elevation: 1,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 3,
  },

  messageText: {
    fontSize: 16,
    color: '#333',
    lineHeight: 22,
  },

  messageTextMine: {
    color: '#fff',
  },

  messageImage: {
    width: 220,
    height: 220,
    borderRadius: 12,
    backgroundColor: '#f1f3f5',
  },

  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 12,
    paddingBottom:
      Platform.OS === 'ios'
        ? 24
        : 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#eee',
    gap: 8,
  },

  imageButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },

  imageButtonText: {
    fontSize: 24,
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

  sendButtonDisabled: {
    backgroundColor: '#ffb3bc',
  },

  sendButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 15,
  },
});