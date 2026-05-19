import { router, useFocusEffect } from 'expo-router';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import React, { useCallback, useState } from 'react'; // ★ useCallback を追加
import { ActivityIndicator, FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { auth, db } from '../../firebaseConfig';

const DEFAULT_IMAGE = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";

export default function MatchesScreen() {
  const [loading, setLoading] = useState(true);
  const [matchedUsers, setMatchedUsers] = useState<any[]>([]);

  // ★ useEffect から useFocusEffect に書き換え
  useFocusEffect(
    useCallback(() => {
      const currentUser = auth.currentUser;
      if (currentUser) {
        fetchMatches(currentUser.uid);
      } else {
        setLoading(false);
      }
    }, [])
  );

  const fetchMatches = async (currentUid: string) => {
    try {
      setLoading(true);
      // ① matches コレクションから、自分のUIDが「members」に含まれるデータを取得
      const q = query(
        collection(db, "matches"),
        where("members", "array-contains", currentUid)
      );
      const querySnapshot = await getDocs(q);

      const userPromises = querySnapshot.docs.map(async (matchDoc) => {
        const data = matchDoc.data();
        // ② members配列から「相手のUID」を特定する
        const partnerUid = data.members.find((id: string) => id !== currentUid);

        if (partnerUid) {
          // ③ 相手のUIDを使って、usersコレクションから詳細情報（名前・写真）を取ってくる
          const userDoc = await getDoc(doc(db, "users", partnerUid));
          if (userDoc.exists()) {
            return {
              id: userDoc.id,
              matchId: matchDoc.id,
              ...userDoc.data()
            };
          }
        }
        return null;
      });

      const results = await Promise.all(userPromises);
      setMatchedUsers(results.filter(u => u !== null));
    } catch (error) {
      console.error("Error fetching matches:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#ff4b67" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>マッチング一覧</Text>
      {matchedUsers.length === 0 ? (
        <Text style={styles.emptyText}>まだマッチングした相手はいません。どんどんスワイプしましょう！</Text>
      ) : (
        <FlatList
          data={matchedUsers}
          keyExtractor={(item) => item.matchId}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.matchItem}
              onPress={() =>
                router.push({
                  pathname: '/chat/[matchId]',
                  params: {
                    matchId: item.matchId,
                    partnerName: item.name ?? '相手',
                  },
                })
              }>
              <Image source={{ uri: item.photoURL || DEFAULT_IMAGE }} style={styles.avatar} />
              <View style={styles.info}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.role}>{item.role}</Text>
                {item.lastMessage ? (
                  <Text style={styles.lastMessage} numberOfLines={1}>
                    {item.lastMessage}
                  </Text>
                ) : (
                  <Text style={styles.chatHint}>タップしてメッセージを送る</Text>
                )}
              </View>
              <Text style={styles.chevron}>›</Text>
            </TouchableOpacity>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f8f9fa', padding: 20, paddingTop: 60 },
  title: { fontSize: 24, fontWeight: 'bold', color: '#333', marginBottom: 20, textAlign: 'center' },
  emptyText: { color: '#888', textAlign: 'center', marginTop: 40, fontSize: 16, lineHeight: 24 },
  matchItem: { flexDirection: 'row', backgroundColor: '#fff', padding: 15, borderRadius: 12, marginBottom: 10, alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#eee' },
  info: { marginLeft: 15, flex: 1 },
  name: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  role: { fontSize: 14, color: '#777', marginTop: 3 },
  lastMessage: { fontSize: 13, color: '#999', marginTop: 6 },
  chatHint: { fontSize: 13, color: '#ff4b67', marginTop: 6 },
  chevron: { fontSize: 28, color: '#ccc', fontWeight: '300' },
});