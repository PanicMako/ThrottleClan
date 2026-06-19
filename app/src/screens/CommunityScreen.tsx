import React, { useState, useEffect } from 'react';
import { StyleSheet, View, ScrollView, TouchableOpacity, SafeAreaView, Modal, TextInput, Alert } from 'react-native';
import { Text } from 'react-native';
import { Users, MessageCircle, Plus, Search, ChevronRight } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import { communityService, postService } from '../services/api';

export default function CommunityScreen({ navigation }: any) {
  const { theme } = useTheme();

  const [groups, setGroups] = useState<any[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [showCreatePostModal, setShowCreatePostModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newPostContent, setNewPostContent] = useState('');
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | undefined>(undefined);

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const groupsData = await communityService.getCommunities();
      const postsData = await postService.getPosts();
      setGroups(Array.isArray(groupsData) ? groupsData : []);
      setPosts(Array.isArray(postsData) ? postsData : []);
    } catch (error) {
      console.error('Failed to fetch community data:', error);
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName) {
      Alert.alert('Error', 'Group name is required');
      return;
    }
    try {
      await communityService.createCommunity({ name: newGroupName, description: newGroupDesc });
      setShowCreateGroupModal(false);
      setNewGroupName('');
      setNewGroupDesc('');
      fetchData();
    } catch (error) {
      Alert.alert('Error', 'Failed to create community');
    }
  };

  const handleCreatePost = async () => {
    if (!newPostContent) {
      Alert.alert('Error', 'Post content is required');
      return;
    }
    try {
      await postService.createPost({ content: newPostContent, communityId: selectedCommunityId });
      setShowCreatePostModal(false);
      setNewPostContent('');
      setSelectedCommunityId(undefined);
      fetchData();
    } catch (error) {
      Alert.alert('Error', 'Failed to create post');
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView style={styles.container}>
        <View style={styles.headerContainer}>
          <Text style={[styles.header, { color: theme.text }]}>Communities</Text>
          <TouchableOpacity>
            <Search size={24} color={theme.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Your Communities</Text>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
            {groups.map((group) => (
              <TouchableOpacity
                key={group.id}
                style={[styles.groupCard, { backgroundColor: theme.surface }]}
                onPress={() => navigation.navigate('CommunityDetail', { communityId: group.id, community: group })}
              >
                <View style={[styles.groupIcon, { backgroundColor: theme.primary }]}>
                  <Users size={24} color={theme.onPrimary} />
                </View>
                <Text style={[styles.groupName, { color: theme.text }]} numberOfLines={1}>{group.name}</Text>
                <Text style={[styles.groupDetails, { color: theme.textTertiary }]}>{group.memberCount || 0} members</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.groupCard, styles.createGroupCard, { borderColor: theme.border }]}
              onPress={() => setShowCreateGroupModal(true)}
            >
              <Plus size={32} color={theme.text} />
              <Text style={[styles.createGroupText, { color: theme.text }]}>New</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Discussions</Text>
            <TouchableOpacity onPress={() => setShowCreatePostModal(true)}>
              <Plus size={24} color={theme.text} />
            </TouchableOpacity>
          </View>

          {posts.map((post) => (
            <TouchableOpacity key={post.id} style={[styles.postCard, { backgroundColor: theme.surface }]}>
              <View style={styles.postContent}>
                <Text style={[styles.postText, { color: theme.text }]}>{post.content}</Text>
                <Text style={[styles.postMeta, { color: theme.textTertiary }]}>
                  {post.user?.name || 'Anonymous'} • {post.community?.name || 'General'}
                </Text>
              </View>
              <View style={[styles.commentBadge, { backgroundColor: theme.background }]}>
                <MessageCircle size={16} color={theme.textSecondary} />
                <Text style={[styles.commentCount, { color: theme.textSecondary }]}>{post.commentCount || 0}</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <Modal visible={showCreateGroupModal} animationType="slide" transparent onRequestClose={() => setShowCreateGroupModal(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Create Community</Text>
            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]}
              placeholder="Community Name"
              placeholderTextColor={theme.textTertiary}
              value={newGroupName}
              onChangeText={setNewGroupName}
            />
            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]}
              placeholder="Description"
              placeholderTextColor={theme.textTertiary}
              value={newGroupDesc}
              onChangeText={setNewGroupDesc}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.surfaceAlt }]} onPress={() => setShowCreateGroupModal(false)}>
                <Text style={{ color: theme.text, fontFamily: 'OpenSans_600SemiBold' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.primary }]} onPress={handleCreateGroup}>
                <Text style={{ color: theme.onPrimary, fontFamily: 'OpenSans_600SemiBold' }}>Create</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showCreatePostModal} animationType="slide" transparent onRequestClose={() => setShowCreatePostModal(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>New Post</Text>
            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.border, height: 100 }]}
              placeholder="What's on your mind?"
              placeholderTextColor={theme.textTertiary}
              multiline
              value={newPostContent}
              onChangeText={setNewPostContent}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 16 }}>
              {groups.map((g) => (
                <TouchableOpacity
                  key={g.id}
                  style={[
                    styles.communityChip,
                    { backgroundColor: selectedCommunityId === g.id ? theme.primary : theme.surfaceAlt },
                  ]}
                  onPress={() => setSelectedCommunityId(selectedCommunityId === g.id ? undefined : g.id)}
                >
                  <Text style={{
                    color: selectedCommunityId === g.id ? theme.onPrimary : theme.text,
                    fontFamily: 'OpenSans_600SemiBold',
                    fontSize: 12,
                  }}>{g.name}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.surfaceAlt }]} onPress={() => setShowCreatePostModal(false)}>
                <Text style={{ color: theme.text, fontFamily: 'OpenSans_600SemiBold' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.primary }]} onPress={handleCreatePost}>
                <Text style={{ color: theme.onPrimary, fontFamily: 'OpenSans_600SemiBold' }}>Post</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, padding: 24 },
  headerContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 40, marginTop: 20 },
  header: { fontSize: 32, fontFamily: 'OpenSans_800ExtraBold', letterSpacing: -1 },
  section: { marginBottom: 40 },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  sectionTitle: { fontSize: 20, fontFamily: 'OpenSans_700Bold' },
  horizontalScroll: { overflow: 'visible' },
  groupCard: { width: 140, padding: 20, borderRadius: 24, marginRight: 16, elevation: 3 },
  groupIcon: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginBottom: 16 },
  groupName: { fontSize: 16, fontFamily: 'OpenSans_700Bold', marginBottom: 4 },
  groupDetails: { fontSize: 12, fontFamily: 'OpenSans_400Regular' },
  createGroupCard: { backgroundColor: 'transparent', borderWidth: 2, borderStyle: 'dashed', justifyContent: 'center', alignItems: 'center', elevation: 0 },
  createGroupText: { marginTop: 8, fontSize: 14, fontFamily: 'OpenSans_600SemiBold' },
  postCard: { flexDirection: 'row', padding: 20, borderRadius: 20, marginBottom: 16, alignItems: 'center' },
  postContent: { flex: 1, paddingRight: 16 },
  postText: { fontSize: 16, fontFamily: 'OpenSans_600SemiBold', marginBottom: 6, lineHeight: 22 },
  postMeta: { fontSize: 13, fontFamily: 'OpenSans_400Regular' },
  commentBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12 },
  commentCount: { marginLeft: 6, fontSize: 13, fontFamily: 'OpenSans_600SemiBold' },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalContent: { width: '100%', borderRadius: 24, padding: 24 },
  modalTitle: { fontSize: 20, fontFamily: 'OpenSans_700Bold', marginBottom: 20 },
  modalInput: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 16, fontFamily: 'OpenSans_400Regular' },
  modalButtons: { flexDirection: 'row', justifyContent: 'flex-end' },
  modalBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, marginLeft: 10 },
  communityChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, marginRight: 8 },
});
