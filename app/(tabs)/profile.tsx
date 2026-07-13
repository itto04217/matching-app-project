import * as ImagePicker from 'expo-image-picker';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { auth, db, storage } from '../../firebaseConfig';

const DEFAULT_IMAGE = "https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png";

export default function ProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  
  // 編集用のState一覧（拡張）
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [age, setAge] = useState('');
  const [hobby, setHobby] = useState('');
  const [favoritePlace, setFavoritePlace] = useState('');
  const [message, setMessage] = useState('');
  const [photoURL, setPhotoURL] = useState(DEFAULT_IMAGE);
  
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        fetchUserProfile(currentUser.uid);
      } else {
        setLoading(false);
      }
    });
    return unsubscribe;
  }, []);

  const fetchUserProfile = async (uid: string) => {
    try {
      const docRef = doc(db, "users", uid);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();
        setName(data.name || '');
        setRole(data.role || '');
        setAge(data.age || '');
        setHobby(data.hobby || '');
        setFavoritePlace(data.favoritePlace || '');
        setMessage(data.message || '');
        setPhotoURL(data.photoURL || DEFAULT_IMAGE);
      }
    } catch (error) {
      console.error("Error fetching profile:", error);
      Alert.alert("エラー", "プロフィール情報の取得に失敗しました。");
    } finally {
      setLoading(false);
    }
  };

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.5,
    });

    if (!result.canceled && result.assets[0].uri) {
      uploadImage(result.assets[0].uri);
    }
  };

  const uploadImage = async (uri: string) => {
    if (!user) return;
    setUploading(true);
    try {
      const response = await fetch(uri);
      const blob = await response.blob();
      const storageRef = ref(storage, `profiles/${user.uid}`);
      
      await uploadBytes(storageRef, blob);
      const downloadURL = await getDownloadURL(storageRef);
      
      setPhotoURL(downloadURL);
      
      const docRef = doc(db, "users", user.uid);
      await updateDoc(docRef, { photoURL: downloadURL });
      
      Alert.alert("成功", "プロフィール写真を更新しました。");
    } catch (error) {
      console.error("Error uploading image:", error);
      Alert.alert("エラー", "画像のアップロードに失敗しました。");
    } finally {
      setUploading(false);
    }
  };

  const handleUpdate = async () => {
    if (!user) return;
    if (!name || !age) {
      Alert.alert("エラー", "名前と年齢は必須入力です。");
      return;
    }
    setSaving(true);
    try {
      const docRef = doc(db, "users", user.uid);
      // 新しい項目をまとめてFirestoreに更新保存
      await updateDoc(docRef, {
        name: name,
        role: role,
        age: age,
        hobby: hobby,
        favoritePlace: favoritePlace,
        message: message,
      });
      Alert.alert("成功", "プロフィールを更新しました。");
    } catch (error) {
      console.error("Error updating profile:", error);
      Alert.alert("エラー", "プロフィールの更新に失敗しました。");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <View style={styles.container}><ActivityIndicator size="large" color="#ff4b67" /></View>;
  if (!user) return <View style={styles.container}><Text>ログインしてください。</Text></View>;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>プロフィール編集</Text>
      
      <View style={styles.form}>
        <View style={styles.imageContainer}>
          <Image source={{ uri: photoURL }} style={styles.profileImage} />
          <TouchableOpacity style={styles.imagePickerButton} onPress={pickImage} disabled={uploading}>
            <Text style={styles.imagePickerText}>{uploading ? "アップロード中..." : "写真を変更"}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.label}>名前</Text>
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="名前を入力" />

        <Text style={styles.label}>年齢</Text>
        <TextInput style={styles.input} value={age} onChangeText={setAge} placeholder="年齢を入力" keyboardType="numeric" />

        <Text style={styles.label}>役割（例: 大学生, 専門学生）</Text>
        <TextInput style={styles.input} value={role} onChangeText={setRole} placeholder="所属や役割を入力" />

        <Text style={styles.label}>趣味</Text>
        <TextInput style={styles.input} value={hobby} onChangeText={setHobby} placeholder="趣味を入力（例: カフェ巡り、ドライブ）" />

        <Text style={styles.label}>好きな場所</Text>
        <TextInput style={styles.input} value={favoritePlace} onChangeText={setFavoritePlace} placeholder="よく行く場所や好きなスポット" />

        <Text style={styles.label}>自己紹介メッセージ</Text>
        <TextInput style={[styles.input, {height: 100, textAlignVertical: 'top'}]} value={message} onChangeText={setMessage} placeholder="自由に自己紹介を書いてみましょう！" multiline />

        <TouchableOpacity style={[styles.button, saving && styles.buttonDisabled]} onPress={handleUpdate} disabled={saving}>
          <Text style={styles.buttonText}>{saving ? "保存中..." : "保存する"}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.logoutButton} onPress={() => auth.signOut()}>
          <Text style={styles.logoutText}>ログアウト</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, backgroundColor: '#f8f9fa', padding: 20, paddingTop: 60 },
  title: { fontSize: 28, fontWeight: 'bold', color: '#333', marginBottom: 30, textAlign: 'center' },
  form: { backgroundColor: '#fff', padding: 20, borderRadius: 15, elevation: 3, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10 },
  imageContainer: { alignItems: 'center', marginBottom: 30 },
  profileImage: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#eee', marginBottom: 10 },
  imagePickerButton: { padding: 8 },
  imagePickerText: { color: '#ff4b67', fontWeight: 'bold' },
  label: { fontSize: 14, color: '#666', marginBottom: 5, fontWeight: '600' },
  input: { height: 50, borderColor: '#ddd', borderWidth: 1, borderRadius: 8, paddingHorizontal: 15, marginBottom: 20, fontSize: 16, backgroundColor: '#fdfdfd' },
  button: { backgroundColor: '#ff4b67', height: 50, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginTop: 10 },
  buttonDisabled: { backgroundColor: '#ffb3bc' },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: 'bold' },
  logoutButton: { marginTop: 20, alignItems: 'center' },
  logoutText: { color: '#888', fontSize: 14 },
});