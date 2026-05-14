import React, { useState, useEffect } from 'react';
import { StyleSheet, View, ScrollView, TouchableOpacity, SafeAreaView, Modal, TextInput, Alert } from 'react-native';
import Text from '../components/CustomText';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';
import { communityService } from '../services/api';

export default function CommunityScreen() {
  const { theme } = useTheme();

  const [groups, setGroups] = useState<any[]>([]);
  const [threads, setThreads] = useState<any[]>([]);
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [showCreatePostModal, setShowCreatePostModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newPostContent, setNewPostContent] = useState('');

  useEffect(() => {
    fetchData();
  }, []);

  const fetchData = async () => {
    try {
      const groupsData = await communityService.getGroups();
      const postsData = await communityService.getPosts();
      setGroups(groupsData);
      setThreads(postsData);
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
      await communityService.createGroup({ name: newGroupName, description: newGroupDesc });
      setShowCreateGroupModal(false);
      setNewGroupName('');
      setNewGroupDesc('');
      fetchData(); // Refresh list
    } catch (error) {
      console.error('Failed to create group:', error);
      Alert.alert('Error', 'Failed to create group');
    }
  };

  const handleCreatePost = async () => {
    if (!newPostContent) {
      Alert.alert('Error', 'Post content is required');
      return;
    }
    try {
      await communityService.createPost({ content: newPostContent });
      setShowCreatePostModal(false);
      setNewPostContent('');
      fetchData(); // Refresh list
    } catch (error) {
      console.error('Failed to create post:', error);
      Alert.alert('Error', 'Failed to create post');
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <ScrollView style={styles.container}>
        <View style={styles.headerContainer}>
          <Text style={[styles.header, { color: theme.text }]}>Communities</Text>
          <TouchableOpacity>
            <Ionicons name="search-outline" size={24} color={theme.text} />
          </TouchableOpacity>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Your Groups</Text>
            <TouchableOpacity><Text style={[styles.seeAll, { color: theme.textSecondary }]}>See All</Text></TouchableOpacity>
          </View>
          
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
            {groups.map((group) => (
              <View key={group.id} style={[styles.groupCard, { backgroundColor: theme.surface }]}>
                <View style={[styles.groupIconPlaceholder, { backgroundColor: theme.primary }]}>
                  <Ionicons name="people" size={24} color={theme.onPrimary} />
                </View>
                <Text style={[styles.groupName, { color: theme.text }]} numberOfLines={1}>{group.name}</Text>
                <Text style={[styles.groupDetails, { color: theme.textTertiary }]}>{group._count?.members || 0} members</Text>
              </View>
            ))}
            <TouchableOpacity 
              style={[styles.groupCard, styles.createGroupCard, { borderColor: theme.border }]}
              onPress={() => setShowCreateGroupModal(true)}
            >
              <Ionicons name="add" size={32} color={theme.text} />
              <Text style={[styles.createGroupText, { color: theme.text }]}>New Group</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={[styles.sectionTitle, { color: theme.text }]}>Discussions (Subreddits)</Text>
            <TouchableOpacity onPress={() => setShowCreatePostModal(true)}>
              <Ionicons name="add" size={24} color={theme.text} />
            </TouchableOpacity>
          </View>
          
          {threads.map((thread) => (
            <TouchableOpacity key={thread.id} style={[styles.threadCard, { backgroundColor: theme.surface }]}>
              <View style={styles.threadContent}>
                <Text style={[styles.threadTitle, { color: theme.text }]}>{thread.content}</Text>
                <Text style={[styles.threadAuthor, { color: theme.textTertiary }]}>Posted by {thread.user?.name || 'Anonymous'}</Text>
              </View>
              <View style={[styles.threadMeta, { backgroundColor: theme.background }]}>
                <Ionicons name="chatbubble-outline" size={16} color={theme.textSecondary} />
                <Text style={[styles.threadReplies, { color: theme.textSecondary }]}>0</Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      {/* Create Group Modal */}
      <Modal
        visible={showCreateGroupModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowCreateGroupModal(false)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Create New Group</Text>
            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]}
              placeholder="Group Name"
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
                <Text style={{ color: theme.text }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.primary }]} onPress={handleCreateGroup}>
                <Text style={{ color: theme.onPrimary }}>Create</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Create Post Modal */}
      <Modal
        visible={showCreatePostModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowCreatePostModal(false)}
      >
        <View style={[styles.modalOverlay, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>New Discussion</Text>
            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.border, height: 100 }]}
              placeholder="What's on your mind?"
              placeholderTextColor={theme.textTertiary}
              multiline
              value={newPostContent}
              onChangeText={setNewPostContent}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.surfaceAlt }]} onPress={() => setShowCreatePostModal(false)}>
                <Text style={{ color: theme.text }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.primary }]} onPress={handleCreatePost}>
                <Text style={{ color: theme.onPrimary }}>Post</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    padding: 24,
  },
  headerContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 40,
    marginTop: 20,
  },
  header: {
    fontSize: 32,
    fontWeight: '800',
    fontFamily: 'OpenSans_800ExtraBold',
    letterSpacing: -1,
  },
  section: {
    marginBottom: 40,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
  },
  seeAll: {
    fontSize: 14,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
  },
  horizontalScroll: {
    overflow: 'visible',
  },
  groupCard: {
    width: 140,
    padding: 20,
    borderRadius: 24,
    marginRight: 16,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 15,
    elevation: 3,
  },
  groupIconPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  groupName: {
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    marginBottom: 4,
  },
  groupDetails: {
    fontSize: 12,
    fontFamily: 'OpenSans_400Regular',
  },
  createGroupCard: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderStyle: 'dashed',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 0,
    shadowOpacity: 0,
  },
  createGroupText: {
    marginTop: 8,
    fontSize: 14,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
  },
  threadCard: {
    flexDirection: 'row',
    padding: 20,
    borderRadius: 20,
    marginBottom: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.03,
    shadowRadius: 10,
    elevation: 2,
  },
  threadContent: {
    flex: 1,
    paddingRight: 16,
  },
  threadTitle: {
    fontSize: 16,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
    marginBottom: 6,
    lineHeight: 22,
  },
  threadAuthor: {
    fontSize: 13,
    fontFamily: 'OpenSans_400Regular',
  },
  threadMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  threadReplies: {
    marginLeft: 6,
    fontSize: 13,
    fontWeight: '600',
    fontFamily: 'OpenSans_600SemiBold',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    width: '100%',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 5,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '700',
    fontFamily: 'OpenSans_700Bold',
    marginBottom: 20,
  },
  modalInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    fontFamily: 'OpenSans_400Regular',
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  modalBtn: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
    marginLeft: 10,
  },
});
