import React, { useState, useEffect } from 'react';
import { StyleSheet, View, ScrollView, TouchableOpacity, SafeAreaView, Modal, TextInput, Alert } from 'react-native';
import { Text } from 'react-native';
import { ArrowLeft, Users, Calendar, MapPin, Shield, MessageCircle, Bike } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import { communityService, postService, rideService } from '../services/api';
import * as Haptics from 'expo-haptics';

export default function CommunityDetailScreen({ navigation, route }: any) {
  const { theme } = useTheme();
  const { communityId } = route.params || {};

  const [community, setCommunity] = useState<any>(null);
  const [posts, setPosts] = useState<any[]>([]);
  const [rides, setRides] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'posts' | 'rides'>('posts');
  const [showCreatePost, setShowCreatePost] = useState(false);
  const [showCreateRide, setShowCreateRide] = useState(false);
  const [newPostContent, setNewPostContent] = useState('');
  const [newRide, setNewRide] = useState({
    title: '',
    description: '',
    startLocation: '',
    endLocation: '',
    dateTime: '',
    maxRiders: '',
    difficulty: 'medium',
  });

  useEffect(() => {
    fetchCommunity();
  }, []);

  const fetchCommunity = async () => {
    try {
      const data = await communityService.getCommunity(communityId);
      setCommunity(data);
      const postsData = await postService.getPosts({ communityId });
      setPosts(Array.isArray(postsData) ? postsData : []);
      const ridesData = await rideService.getRides({ communityId });
      setRides(Array.isArray(ridesData) ? ridesData : []);
    } catch (error) {
      console.error('Failed to fetch community:', error);
    }
  };

  const handleCreatePost = async () => {
    if (!newPostContent) return;
    try {
      await postService.createPost({ content: newPostContent, communityId });
      setShowCreatePost(false);
      setNewPostContent('');
      fetchCommunity();
    } catch (error) {
      Alert.alert('Error', 'Failed to create post');
    }
  };

  const handleCreateRide = async () => {
    if (!newRide.title || !newRide.dateTime) {
      Alert.alert('Error', 'Title and date/time are required');
      return;
    }
    try {
      await rideService.createRide({ ...newRide, communityId });
      setShowCreateRide(false);
      setNewRide({ title: '', description: '', startLocation: '', endLocation: '', dateTime: '', maxRiders: '', difficulty: 'medium' });
      fetchCommunity();
    } catch (error) {
      Alert.alert('Error', 'Failed to create ride');
    }
  };

  const getInitials = (name: string) => name ? name.charAt(0).toUpperCase() : '?';

  if (!community) {
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
        <View style={styles.container}>
          <Text style={{ color: theme.textSecondary, fontFamily: 'OpenSans_400Regular' }}>Loading...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.headerBar}>
        <AnimatedButton onPress={() => navigation.goBack()} style={[styles.backBtn, { backgroundColor: theme.surface }]}>
          <ArrowLeft size={24} color={theme.text} />
        </AnimatedButton>
        <Text style={[styles.headerTitle, { color: theme.text }]} numberOfLines={1}>{community.name}</Text>
      </View>

      <ScrollView style={styles.container}>
        <View style={[styles.coverArea, { backgroundColor: theme.surface }]}>
          <View style={[styles.coverInitials, { backgroundColor: theme.primary }]}>
            <Text style={[styles.coverInitialsText, { color: theme.onPrimary }]}>
              {getInitials(community.name)}
            </Text>
          </View>
        </View>

        <View style={styles.infoSection}>
          <Text style={[styles.description, { color: theme.textSecondary }]}>{community.description || 'No description'}</Text>
          <View style={styles.statRow}>
            <View style={styles.stat}>
              <Users size={16} color={theme.textSecondary} />
              <Text style={[styles.statText, { color: theme.textSecondary }]}>{community.memberCount || 0} members</Text>
            </View>
            <View style={styles.stat}>
              <Shield size={16} color={theme.textSecondary} />
              <Text style={[styles.statText, { color: theme.textSecondary }]}>{community.privacy || 'Public'}</Text>
            </View>
          </View>
        </View>

        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'posts' && { borderBottomColor: theme.primary, borderBottomWidth: 2 }]}
            onPress={() => setActiveTab('posts')}
          >
            <Text style={[styles.tabText, { color: activeTab === 'posts' ? theme.text : theme.textTertiary }]}>Posts</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tab, activeTab === 'rides' && { borderBottomColor: theme.primary, borderBottomWidth: 2 }]}
            onPress={() => setActiveTab('rides')}
          >
            <Text style={[styles.tabText, { color: activeTab === 'rides' ? theme.text : theme.textTertiary }]}>Rides</Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'posts' ? (
          <>
            {posts.map((post) => (
              <View key={post.id} style={[styles.postCard, { backgroundColor: theme.surface }]}>
                <Text style={[styles.postContent, { color: theme.text }]}>{post.content}</Text>
                <Text style={[styles.postAuthor, { color: theme.textTertiary }]}>By {post.user?.name || 'Anonymous'}</Text>
              </View>
            ))}
            <AnimatedButton
              style={[styles.actionBtn, { backgroundColor: theme.primary }]}
              onPress={() => setShowCreatePost(true)}
            >
              <MessageCircle size={20} color={theme.onPrimary} />
              <Text style={[styles.actionBtnText, { color: theme.onPrimary }]}>Create Post</Text>
            </AnimatedButton>
          </>
        ) : (
          <>
            {rides.map((ride) => (
              <TouchableOpacity
                key={ride.id}
                style={[styles.rideCard, { backgroundColor: theme.surface }]}
                onPress={() => navigation.navigate('RideDetail', { rideId: ride.id })}
              >
                <Text style={[styles.rideTitle, { color: theme.text }]}>{ride.title}</Text>
                <View style={styles.rideDetail}>
                  <Calendar size={14} color={theme.textSecondary} />
                  <Text style={[styles.rideDetailText, { color: theme.textSecondary }]}>{ride.dateTime || 'TBD'}</Text>
                </View>
                <View style={styles.rideDetail}>
                  <MapPin size={14} color={theme.textSecondary} />
                  <Text style={[styles.rideDetailText, { color: theme.textSecondary }]}>{ride.startLocation || 'TBD'}</Text>
                </View>
                <View style={styles.rideFooter}>
                  <View style={[styles.difficultyBadge, {
                    backgroundColor: ride.difficulty === 'hard' ? '#ff4444' : ride.difficulty === 'medium' ? '#ffaa00' : '#44bb66'
                  }]}>
                    <Text style={styles.difficultyText}>{ride.difficulty || 'medium'}</Text>
                  </View>
                  <Text style={[styles.rideParticipants, { color: theme.textSecondary }]}>
                    <Users size={12} color={theme.textSecondary} /> {ride.participantCount || 0}/{ride.maxRiders || '∞'}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
            <AnimatedButton
              style={[styles.actionBtn, { backgroundColor: theme.primary }]}
              onPress={() => setShowCreateRide(true)}
            >
              <Bike size={20} color={theme.onPrimary} />
              <Text style={[styles.actionBtnText, { color: theme.onPrimary }]}>Create Ride</Text>
            </AnimatedButton>
          </>
        )}
      </ScrollView>

      <Modal visible={showCreatePost} animationType="slide" transparent onRequestClose={() => setShowCreatePost(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>New Post</Text>
            <TextInput
              style={[styles.modalInput, { color: theme.text, borderColor: theme.border, height: 100 }]}
              placeholder="Write something..."
              placeholderTextColor={theme.textTertiary}
              multiline
              value={newPostContent}
              onChangeText={setNewPostContent}
            />
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.surfaceAlt }]} onPress={() => setShowCreatePost(false)}>
                <Text style={{ color: theme.text, fontFamily: 'OpenSans_600SemiBold' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.primary }]} onPress={handleCreatePost}>
                <Text style={{ color: theme.onPrimary, fontFamily: 'OpenSans_600SemiBold' }}>Post</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={showCreateRide} animationType="slide" transparent onRequestClose={() => setShowCreateRide(false)}>
        <View style={[styles.modalOverlay, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <Text style={[styles.modalTitle, { color: theme.text }]}>Create Ride</Text>
            <TextInput style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]} placeholder="Title" placeholderTextColor={theme.textTertiary} value={newRide.title} onChangeText={(t) => setNewRide({ ...newRide, title: t })} />
            <TextInput style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]} placeholder="Description" placeholderTextColor={theme.textTertiary} value={newRide.description} onChangeText={(t) => setNewRide({ ...newRide, description: t })} />
            <TextInput style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]} placeholder="Start Location" placeholderTextColor={theme.textTertiary} value={newRide.startLocation} onChangeText={(t) => setNewRide({ ...newRide, startLocation: t })} />
            <TextInput style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]} placeholder="End Location" placeholderTextColor={theme.textTertiary} value={newRide.endLocation} onChangeText={(t) => setNewRide({ ...newRide, endLocation: t })} />
            <TextInput style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]} placeholder="Date & Time (YYYY-MM-DD HH:MM)" placeholderTextColor={theme.textTertiary} value={newRide.dateTime} onChangeText={(t) => setNewRide({ ...newRide, dateTime: t })} />
            <TextInput style={[styles.modalInput, { color: theme.text, borderColor: theme.border }]} placeholder="Max Riders" placeholderTextColor={theme.textTertiary} keyboardType="numeric" value={newRide.maxRiders} onChangeText={(t) => setNewRide({ ...newRide, maxRiders: t })} />
            <View style={styles.difficultyPicker}>
              {['easy', 'medium', 'hard'].map((d) => (
                <TouchableOpacity
                  key={d}
                  style={[styles.diffOption, { backgroundColor: newRide.difficulty === d ? theme.primary : theme.surfaceAlt }]}
                  onPress={() => setNewRide({ ...newRide, difficulty: d })}
                >
                  <Text style={{ color: newRide.difficulty === d ? theme.onPrimary : theme.text, fontFamily: 'OpenSans_600SemiBold' }}>
                    {d.charAt(0).toUpperCase() + d.slice(1)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.modalButtons}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.surfaceAlt }]} onPress={() => setShowCreateRide(false)}>
                <Text style={{ color: theme.text, fontFamily: 'OpenSans_600SemiBold' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: theme.primary }]} onPress={handleCreateRide}>
                <Text style={{ color: theme.onPrimary, fontFamily: 'OpenSans_600SemiBold' }}>Create</Text>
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
  headerBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  backBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  headerTitle: { fontSize: 20, fontFamily: 'OpenSans_700Bold', flex: 1 },
  coverArea: { borderRadius: 24, height: 120, justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  coverInitials: { width: 64, height: 64, borderRadius: 32, justifyContent: 'center', alignItems: 'center' },
  coverInitialsText: { fontSize: 28, fontFamily: 'OpenSans_800ExtraBold' },
  infoSection: { marginBottom: 24 },
  description: { fontSize: 14, fontFamily: 'OpenSans_400Regular', marginBottom: 12, lineHeight: 20 },
  statRow: { flexDirection: 'row', gap: 24 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  statText: { fontSize: 13, fontFamily: 'OpenSans_600SemiBold' },
  tabBar: { flexDirection: 'row', marginBottom: 20 },
  tab: { flex: 1, paddingVertical: 10, alignItems: 'center' },
  tabText: { fontSize: 16, fontFamily: 'OpenSans_600SemiBold' },
  postCard: { padding: 20, borderRadius: 20, marginBottom: 16 },
  postContent: { fontSize: 16, fontFamily: 'OpenSans_600SemiBold', marginBottom: 8, lineHeight: 22 },
  postAuthor: { fontSize: 13, fontFamily: 'OpenSans_400Regular' },
  actionBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', padding: 16, borderRadius: 100, marginTop: 10, marginBottom: 40 },
  actionBtnText: { marginLeft: 8, fontSize: 16, fontFamily: 'OpenSans_700Bold' },
  rideCard: { padding: 20, borderRadius: 20, marginBottom: 16 },
  rideTitle: { fontSize: 18, fontFamily: 'OpenSans_700Bold', marginBottom: 12 },
  rideDetail: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  rideDetailText: { fontSize: 14, fontFamily: 'OpenSans_400Regular' },
  rideFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 },
  difficultyBadge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 20 },
  difficultyText: { color: '#fff', fontSize: 12, fontFamily: 'OpenSans_700Bold', textTransform: 'uppercase' },
  rideParticipants: { fontSize: 13, fontFamily: 'OpenSans_600SemiBold' },
  modalOverlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  modalContent: { width: '100%', borderRadius: 24, padding: 24, maxHeight: '80%' },
  modalTitle: { fontSize: 20, fontFamily: 'OpenSans_700Bold', marginBottom: 20 },
  modalInput: { borderWidth: 1, borderRadius: 12, padding: 12, marginBottom: 12, fontFamily: 'OpenSans_400Regular' },
  modalButtons: { flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 },
  modalBtn: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 10, marginLeft: 10 },
  difficultyPicker: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  diffOption: { flex: 1, padding: 10, borderRadius: 10, alignItems: 'center' },
});
