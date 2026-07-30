import * as ImagePicker from 'expo-image-picker';
import { onAuthStateChanged, User } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { auth, db } from '../../firebaseConfig';

const DEFAULT_IMAGE =
  'https://cdn.pixabay.com/photo/2015/10/05/22/37/blank-profile-picture-973460_1280.png';

const MBTI_OPTIONS = [
  'INTJ',
  'INTP',
  'ENTJ',
  'ENTP',
  'INFJ',
  'INFP',
  'ENFJ',
  'ENFP',
  'ISTJ',
  'ISFJ',
  'ESTJ',
  'ESFJ',
  'ISTP',
  'ISFP',
  'ESTP',
  'ESFP',
];

export default function ProfileScreen() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);

  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [role, setRole] = useState('');
  const [area, setArea] = useState('');
  const [mbti, setMbti] = useState('');
  const [favoriteMusic, setFavoriteMusic] = useState('');
  const [favoriteGames, setFavoriteGames] = useState('');
  const [hobby, setHobby] = useState('');
  const [favoritePlace, setFavoritePlace] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customContent, setCustomContent] = useState('');
  const [message, setMessage] = useState('');
  const [photoURL, setPhotoURL] = useState(DEFAULT_IMAGE);

  const [visibleFields, setVisibleFields] = useState<string[]>([
    'role',
    'area',
    'mbti',
  ]);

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
      const docRef = doc(db, 'users', uid);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        const data = docSnap.data();

        setName(data.name || '');
        setAge(data.age || '');
        setRole(data.role || '');
        setArea(data.area || '');
        setMbti(data.mbti || '');
        setFavoriteMusic(data.favoriteMusic || '');
        setFavoriteGames(data.favoriteGames || '');
        setHobby(data.hobby || '');
        setFavoritePlace(data.favoritePlace || '');
        setCustomTitle(data.customTitle || '');
        setCustomContent(data.customContent || '');
        setMessage(data.message || '');
        setPhotoURL(data.photoURL || DEFAULT_IMAGE);

        if (data.visibleFields) {
          setVisibleFields(data.visibleFields);
        }
      }
    } catch (error) {
      console.error('プロフィール取得エラー:', error);
    } finally {
      setLoading(false);
    }
  };

  const toggleFieldVisibility = (fieldKey: string) => {
    setVisibleFields((prev) =>
      prev.includes(fieldKey)
        ? prev.filter((key) => key !== fieldKey)
        : [...prev, fieldKey]
    );
  };

  const pickImage = async () => {
    if (!user) {
      Alert.alert(
        'エラー',
        'ログイン情報を確認できませんでした。'
      );
      return;
    }

    try {
      const result =
        await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsEditing: true,
          aspect: [1, 1],
          quality: 0.2,
          base64: true,
        });

      if (result.canceled) {
        return;
      }

      const asset = result.assets[0];

      if (!asset.base64) {
        Alert.alert(
          'エラー',
          '画像データを読み込めませんでした。別の画像を選択してください。'
        );
        return;
      }

      const imageData =
        `data:image/jpeg;base64,${asset.base64}`;

      const MAX_IMAGE_LENGTH = 700000;

      if (imageData.length > MAX_IMAGE_LENGTH) {
        Alert.alert(
          '画像サイズが大きすぎます',
          'より小さい画像を選択してください。'
        );
        return;
      }

      setUploading(true);

      await updateDoc(doc(db, 'users', user.uid), {
        photoURL: imageData,
      });

      setPhotoURL(imageData);

      console.log('Firestore画像保存成功:', {
        base64Length: imageData.length,
        originalFileSize: asset.fileSize,
      });

      Alert.alert(
        '成功',
        'プロフィール写真を更新しました。'
      );
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : '不明なエラーが発生しました。';

      console.error('画像保存エラー:', error);

      Alert.alert('画像保存エラー', message);
    } finally {
      setUploading(false);
    }
  };

  const handleUpdate = async () => {
    if (!user) {
      return;
    }

    if (!name.trim() || !age.trim()) {
      Alert.alert(
        'エラー',
        '名前と年齢は必須入力です。'
      );
      return;
    }

    setSaving(true);

    try {
      const docRef = doc(db, 'users', user.uid);

      await updateDoc(docRef, {
        name: name.trim(),
        age: age.trim(),
        role: role.trim(),
        area: area.trim(),
        mbti,
        favoriteMusic: favoriteMusic.trim(),
        favoriteGames: favoriteGames.trim(),
        hobby: hobby.trim(),
        favoritePlace: favoritePlace.trim(),
        customTitle: customTitle.trim(),
        customContent: customContent.trim(),
        message: message.trim(),
        visibleFields,
      });

      Alert.alert(
        '成功',
        'プロフィール情報を更新しました。'
      );
    } catch (error) {
      console.error('プロフィール更新エラー:', error);

      Alert.alert(
        'エラー',
        'プロフィールの更新に失敗しました。'
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator
          size="large"
          color="#ff4b67"
        />
      </View>
    );
  }

  if (!user) {
    return (
      <View style={styles.loadingContainer}>
        <Text style={styles.loginMessage}>
          ログインしてください。
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>
        プロフィール編集
      </Text>

      <View style={styles.form}>
        <View style={styles.imageContainer}>
          <Image
            source={{ uri: photoURL }}
            style={styles.profileImage}
          />

          <TouchableOpacity
            style={styles.imagePickerButton}
            onPress={pickImage}
            disabled={uploading}
          >
            <Text style={styles.imagePickerText}>
              {uploading
                ? '画像を保存中...'
                : '写真を変更'}
            </Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionHeader}>
          基本情報
        </Text>

        <Text style={styles.sectionDescription}>
          名前と年齢はホームカードに常に表示されます。
        </Text>

        <Text style={styles.label}>
          名前（必須）
        </Text>

        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="名前を入力"
          placeholderTextColor="#666"
        />

        <Text style={styles.label}>
          年齢（必須）
        </Text>

        <TextInput
          style={styles.input}
          value={age}
          onChangeText={setAge}
          placeholder="年齢を入力"
          placeholderTextColor="#666"
          keyboardType="numeric"
        />

        <View style={styles.divider} />

        <Text style={styles.sectionHeader}>
          追加項目
        </Text>

        <Text style={styles.sectionDescription}>
          スイッチをオンにすると、ホームカードにも表示されます。
        </Text>

        <View style={styles.fieldHeader}>
          <Text style={styles.label}>
            肩書き・役割
          </Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              カードに表示
            </Text>

            <Switch
              value={visibleFields.includes('role')}
              onValueChange={() =>
                toggleFieldVisibility('role')
              }
              trackColor={{
                false: '#b0b0b0',
                true: '#ff9aaa',
              }}
              thumbColor={
                visibleFields.includes('role')
                  ? '#ff4b67'
                  : '#f4f4f4'
              }
            />
          </View>
        </View>

        <TextInput
          style={styles.input}
          value={role}
          onChangeText={setRole}
          placeholder="例：大学生、エンジニア"
          placeholderTextColor="#666"
        />

        <View style={styles.fieldHeader}>
          <Text style={styles.label}>
            よく行くエリア
          </Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              カードに表示
            </Text>

            <Switch
              value={visibleFields.includes('area')}
              onValueChange={() =>
                toggleFieldVisibility('area')
              }
              trackColor={{
                false: '#b0b0b0',
                true: '#ff9aaa',
              }}
              thumbColor={
                visibleFields.includes('area')
                  ? '#ff4b67'
                  : '#f4f4f4'
              }
            />
          </View>
        </View>

        <TextInput
          style={styles.input}
          value={area}
          onChangeText={setArea}
          placeholder="例：那覇周辺、北谷"
          placeholderTextColor="#666"
        />

        <View style={styles.fieldHeader}>
          <Text style={styles.label}>
            MBTI
          </Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              カードに表示
            </Text>

            <Switch
              value={visibleFields.includes('mbti')}
              onValueChange={() =>
                toggleFieldVisibility('mbti')
              }
              trackColor={{
                false: '#b0b0b0',
                true: '#ff9aaa',
              }}
              thumbColor={
                visibleFields.includes('mbti')
                  ? '#ff4b67'
                  : '#f4f4f4'
              }
            />
          </View>
        </View>

        <View style={styles.mbtiContainer}>
          {MBTI_OPTIONS.map((item) => (
            <TouchableOpacity
              key={item}
              style={[
                styles.mbtiChip,
                mbti === item &&
                  styles.mbtiChipSelected,
              ]}
              onPress={() =>
                setMbti(
                  mbti === item ? '' : item
                )
              }
            >
              <Text
                style={[
                  styles.mbtiChipText,
                  mbti === item &&
                    styles.mbtiChipTextSelected,
                ]}
              >
                {item}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.fieldHeader}>
          <Text style={styles.label}>
            好きな音楽・アーティスト
          </Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              カードに表示
            </Text>

            <Switch
              value={visibleFields.includes(
                'favoriteMusic'
              )}
              onValueChange={() =>
                toggleFieldVisibility(
                  'favoriteMusic'
                )
              }
              trackColor={{
                false: '#b0b0b0',
                true: '#ff9aaa',
              }}
              thumbColor={
                visibleFields.includes(
                  'favoriteMusic'
                )
                  ? '#ff4b67'
                  : '#f4f4f4'
              }
            />
          </View>
        </View>

        <TextInput
          style={styles.input}
          value={favoriteMusic}
          onChangeText={setFavoriteMusic}
          placeholder="例：邦ロック、Vaundy"
          placeholderTextColor="#666"
        />

        <View style={styles.fieldHeader}>
          <Text style={styles.label}>
            ハマっているゲーム・アニメ
          </Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              カードに表示
            </Text>

            <Switch
              value={visibleFields.includes(
                'favoriteGames'
              )}
              onValueChange={() =>
                toggleFieldVisibility(
                  'favoriteGames'
                )
              }
              trackColor={{
                false: '#b0b0b0',
                true: '#ff9aaa',
              }}
              thumbColor={
                visibleFields.includes(
                  'favoriteGames'
                )
                  ? '#ff4b67'
                  : '#f4f4f4'
              }
            />
          </View>
        </View>

        <TextInput
          style={styles.input}
          value={favoriteGames}
          onChangeText={setFavoriteGames}
          placeholder="例：Apex、スマブラ、アニメ"
          placeholderTextColor="#666"
        />

        <View style={styles.fieldHeader}>
          <Text style={styles.label}>
            趣味
          </Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              カードに表示
            </Text>

            <Switch
              value={visibleFields.includes('hobby')}
              onValueChange={() =>
                toggleFieldVisibility('hobby')
              }
              trackColor={{
                false: '#b0b0b0',
                true: '#ff9aaa',
              }}
              thumbColor={
                visibleFields.includes('hobby')
                  ? '#ff4b67'
                  : '#f4f4f4'
              }
            />
          </View>
        </View>

        <TextInput
          style={styles.input}
          value={hobby}
          onChangeText={setHobby}
          placeholder="例：ドライブ、カフェ巡り"
          placeholderTextColor="#666"
        />

        <View style={styles.fieldHeader}>
          <Text style={styles.label}>
            好きな場所
          </Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              カードに表示
            </Text>

            <Switch
              value={visibleFields.includes(
                'favoritePlace'
              )}
              onValueChange={() =>
                toggleFieldVisibility(
                  'favoritePlace'
                )
              }
              trackColor={{
                false: '#b0b0b0',
                true: '#ff9aaa',
              }}
              thumbColor={
                visibleFields.includes(
                  'favoritePlace'
                )
                  ? '#ff4b67'
                  : '#f4f4f4'
              }
            />
          </View>
        </View>

        <TextInput
          style={styles.input}
          value={favoritePlace}
          onChangeText={setFavoritePlace}
          placeholder="例：美ら海水族館、アメリカンビレッジ"
          placeholderTextColor="#666"
        />

        <View style={styles.divider} />

        <Text style={styles.sectionHeader}>
          自由項目
        </Text>

        <Text style={styles.sectionDescription}>
          自分で質問のタイトルと回答を設定できます。
        </Text>

        <View style={styles.fieldHeader}>
          <Text style={styles.label}>
            自由質問のタイトル
          </Text>

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>
              カードに表示
            </Text>

            <Switch
              value={visibleFields.includes('custom')}
              onValueChange={() =>
                toggleFieldVisibility('custom')
              }
              trackColor={{
                false: '#b0b0b0',
                true: '#ff9aaa',
              }}
              thumbColor={
                visibleFields.includes('custom')
                  ? '#ff4b67'
                  : '#f4f4f4'
              }
            />
          </View>
        </View>

        <TextInput
          style={styles.input}
          value={customTitle}
          onChangeText={setCustomTitle}
          placeholder="例：休日の過ごし方"
          placeholderTextColor="#666"
        />

        <Text style={styles.label}>
          自由質問の内容
        </Text>

        <TextInput
          style={[
            styles.input,
            styles.multilineInputSmall,
          ]}
          value={customContent}
          onChangeText={setCustomContent}
          placeholder="例：のんびりカフェで読書しています"
          placeholderTextColor="#666"
          multiline
          textAlignVertical="top"
        />

        <Text style={styles.label}>
          一言メッセージ
        </Text>

        <TextInput
          style={[
            styles.input,
            styles.multilineInput,
          ]}
          value={message}
          onChangeText={setMessage}
          placeholder="自己紹介メッセージを入力"
          placeholderTextColor="#666"
          multiline
          textAlignVertical="top"
        />

        <TouchableOpacity
          style={[
            styles.button,
            saving && styles.buttonDisabled,
          ]}
          onPress={handleUpdate}
          disabled={saving}
        >
          <Text style={styles.buttonText}>
            {saving ? '保存中...' : '保存する'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.logoutButton}
          onPress={() => auth.signOut()}
        >
          <Text style={styles.logoutText}>
            ログアウト
          </Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
  },

  loginMessage: {
    fontSize: 16,
    color: '#333',
    fontWeight: '600',
  },

  container: {
    flexGrow: 1,
    backgroundColor: '#f8f9fa',
    padding: 20,
    paddingTop: 60,
    paddingBottom: 40,
  },

  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 20,
    textAlign: 'center',
  },

  form: {
    backgroundColor: '#fff',
    padding: 20,
    borderRadius: 15,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },

  imageContainer: {
    alignItems: 'center',
    marginBottom: 20,
  },

  profileImage: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#ddd',
    marginBottom: 8,
  },

  imagePickerButton: {
    paddingHorizontal: 12,
    paddingVertical: 7,
  },

  imagePickerText: {
    color: '#ff4b67',
    fontWeight: 'bold',
    fontSize: 14,
  },

  sectionHeader: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#ff4b67',
    marginTop: 16,
    marginBottom: 5,
  },

  sectionDescription: {
    fontSize: 13,
    color: '#555',
    lineHeight: 19,
    marginBottom: 14,
  },

  fieldHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },

  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },

  switchLabel: {
    fontSize: 12,
    color: '#444',
    fontWeight: '600',
  },

  label: {
    fontSize: 14,
    color: '#222',
    fontWeight: '700',
    marginBottom: 6,
  },

  input: {
    height: 48,
    borderColor: '#aaa',
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    fontSize: 15,
    backgroundColor: '#fff',
    color: '#111',
  },

  multilineInputSmall: {
    height: 70,
  },

  multilineInput: {
    height: 100,
  },

  divider: {
    height: 1,
    backgroundColor: '#d8d8d8',
    marginVertical: 14,
  },

  mbtiContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 16,
  },

  mbtiChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 15,
    backgroundColor: '#e5e7e9',
    borderWidth: 1,
    borderColor: '#c7c9cc',
  },

  mbtiChipSelected: {
    backgroundColor: '#ff4b67',
    borderColor: '#ff4b67',
  },

  mbtiChipText: {
    fontSize: 13,
    color: '#222',
    fontWeight: '600',
  },

  mbtiChipTextSelected: {
    color: '#fff',
    fontWeight: 'bold',
  },

  button: {
    backgroundColor: '#ff4b67',
    height: 52,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
  },

  buttonDisabled: {
    backgroundColor: '#ffb3bc',
  },

  buttonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
  },

  logoutButton: {
    marginTop: 20,
    alignItems: 'center',
    paddingVertical: 8,
  },

  logoutText: {
    color: '#555',
    fontSize: 14,
    fontWeight: '600',
  },
});