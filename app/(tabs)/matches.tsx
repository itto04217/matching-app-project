import { router, useFocusEffect } from 'expo-router';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import React, { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { auth, db } from '../../firebaseConfig';

const DEFAULT_IMAGE = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";

export default function MatchesScreen() {
  const [loading, setLoading] = useState(true);
  const [matchedUsers, setMatchedUsers] = useState<any[]>([]);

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
      const q = query(
        collection(db, "matches"),
        where("members", "array-contains", currentUid)
      );
      const querySnapshot = await getDocs(q);

      const userPromises = querySnapshot.docs.map(async (matchDoc) => {
        const data = matchDoc.data();
        const partnerUid = data.members.find((id: string) => id !== currentUid);

        if (partnerUid) {
          const userDoc = await getDoc(doc(db, "users", partnerUid));
          if (userDoc.exists()) {
            return {
              id: userDoc.id,
              matchId: matchDoc.id,
              ...userDoc.data(),
              lastMessage: data.lastMessage || '',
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
      <Text style={styles.title}>マッチ</Text>
      {matchedUsers.length === 0 ? (
        <View style={styles.emptyState}>
          <View style={styles.emptyIconCircle}>
            <Text style={styles.emptyIcon}>♡</Text>
          </View>
          <Text style={styles.emptyTitle}>まだマッチはいません</Text>
          <Text style={styles.emptyText}>
            気になる人にLIKEを送ってみましょう。{'\n'}
            相手もLIKEするとマッチが成立します。
          </Text>
          <TouchableOpacity
            style={styles.emptyCta}
            onPress={() => router.navigate('/')}
          >
            <Text style={styles.emptyCtaText}>スワイプをはじめる</Text>
          </TouchableOpacity>
        </View>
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
  title: { fontSize: 24, fontWeight: 'bold', color: '#1F2430', marginBottom: 20, textAlign: 'center' },
  emptyState: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 30, paddingBottom: 80 },
  emptyIconCircle: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#FFE4E9', justifyContent: 'center', alignItems: 'center', marginBottom: 22 },
  emptyIcon: { fontSize: 46, color: '#ff4b67', marginTop: -4 },
  emptyTitle: { fontSize: 18, fontWeight: 'bold', color: '#1F2430', marginBottom: 10 },
  emptyText: { color: '#8A94A6', textAlign: 'center', fontSize: 14, lineHeight: 22, marginBottom: 26 },
  emptyCta: { backgroundColor: '#ff4b67', height: 50, paddingHorizontal: 30, borderRadius: 25, justifyContent: 'center', alignItems: 'center', shadowColor: '#ff4b67', shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
  emptyCtaText: { color: '#fff', fontSize: 16, fontWeight: 'bold' },
  matchItem: { flexDirection: 'row', backgroundColor: '#fff', padding: 15, borderRadius: 12, marginBottom: 10, alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 5 },
  avatar: { width: 60, height: 60, borderRadius: 30, backgroundColor: '#eee' },
  info: { marginLeft: 15, flex: 1 },
  name: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  role: { fontSize: 14, color: '#777', marginTop: 3 },
  lastMessage: { fontSize: 13, color: '#999', marginTop: 6 },
  chatHint: { fontSize: 13, color: '#ff4b67', marginTop: 6 },
  chevron: { fontSize: 28, color: '#ccc', fontWeight: '300' },
});