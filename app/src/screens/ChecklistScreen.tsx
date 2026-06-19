import React, { useState, useEffect } from 'react';
import { StyleSheet, View, ScrollView, SafeAreaView, TouchableOpacity, Alert } from 'react-native';
import { Text } from 'react-native';
import { ArrowLeft, ClipboardCheck, FileText, Backpack, Shield, Phone, Scale, ChevronDown, ChevronRight } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import AnimatedButton from '../components/AnimatedButton';
import { tripService } from '../services/api';

interface ChecklistItem {
  id: string;
  category: string;
  text: string;
  notes?: string;
  isRequired: boolean;
  isChecked: boolean;
}

const CATEGORIES = [
  { key: 'Documents', label: 'Documents', icon: FileText },
  { key: 'Gear', label: 'Gear', icon: Backpack },
  { key: 'Permits/Visa', label: 'Permits/Visa', icon: Shield },
  { key: 'Emergency', label: 'Emergency', icon: Phone },
  { key: 'Road Rules', label: 'Road Rules', icon: Scale },
];

const DEFAULT_ITEMS: ChecklistItem[] = [
  { id: 'doc-1', category: 'Documents', text: 'Passport', notes: 'Check expiry date', isRequired: true, isChecked: false },
  { id: 'doc-2', category: 'Documents', text: 'International Driving Permit', notes: 'Required for most countries', isRequired: true, isChecked: false },
  { id: 'doc-3', category: 'Documents', text: 'Bike Registration', notes: 'RC copy', isRequired: true, isChecked: false },
  { id: 'doc-4', category: 'Documents', text: 'Insurance Papers', notes: 'Valid third-party & comprehensive', isRequired: true, isChecked: false },
  { id: 'doc-5', category: 'Documents', text: 'Visa', notes: 'Check requirements per country', isRequired: true, isChecked: false },
  { id: 'gear-1', category: 'Gear', text: 'Helmet (DOT/ECE)', notes: 'Full-face recommended', isRequired: true, isChecked: false },
  { id: 'gear-2', category: 'Gear', text: 'Riding Jacket', notes: 'With armor', isRequired: false, isChecked: false },
  { id: 'gear-3', category: 'Gear', text: 'Gloves', notes: 'Waterproof recommended', isRequired: false, isChecked: false },
  { id: 'gear-4', category: 'Gear', text: 'Rain Gear', notes: '', isRequired: false, isChecked: false },
  { id: 'gear-5', category: 'Gear', text: 'First Aid Kit', notes: 'Include emergency supplies', isRequired: true, isChecked: false },
  { id: 'gear-6', category: 'Gear', text: 'Tool Kit', notes: 'Basic repair tools', isRequired: false, isChecked: false },
  { id: 'perm-1', category: 'Permits/Visa', text: 'Border Permits', notes: 'Check if needed for crossing', isRequired: true, isChecked: false },
  { id: 'perm-2', category: 'Permits/Visa', text: 'National Park Entry', notes: '', isRequired: false, isChecked: false },
  { id: 'perm-3', category: 'Permits/Visa', text: 'Vehicle Import Permit', notes: 'For temporary import', isRequired: true, isChecked: false },
  { id: 'emerg-1', category: 'Emergency', text: 'Local Police Number', notes: 'Save in phone', isRequired: true, isChecked: false },
  { id: 'emerg-2', category: 'Emergency', text: 'Ambulance', notes: 'Local emergency number', isRequired: true, isChecked: false },
  { id: 'emerg-3', category: 'Emergency', text: 'Embassy Contact', notes: 'Your country embassy', isRequired: true, isChecked: false },
  { id: 'emerg-4', category: 'Emergency', text: 'Roadside Assistance', notes: 'Local towing service', isRequired: false, isChecked: false },
  { id: 'rule-1', category: 'Road Rules', text: 'Left/Right Hand Drive', notes: 'Know which side', isRequired: true, isChecked: false },
  { id: 'rule-2', category: 'Road Rules', text: 'Toll Roads', notes: 'Carry cash/tag', isRequired: false, isChecked: false },
  { id: 'rule-3', category: 'Road Rules', text: 'Speed Limits', notes: 'Research local limits', isRequired: true, isChecked: false },
  { id: 'rule-4', category: 'Road Rules', text: 'Helmet Laws', notes: 'Mandatory in most places', isRequired: true, isChecked: false },
];

export default function ChecklistScreen({ navigation, route }: any) {
  const { theme } = useTheme();
  const { tripId, tripTitle } = route.params || {};

  const [items, setItems] = useState<ChecklistItem[]>(DEFAULT_ITEMS);
  const [expandedCategories, setExpandedCategories] = useState<string[]>(CATEGORIES.map(c => c.key));

  useEffect(() => {
    if (tripId) fetchChecklist();
  }, [tripId]);

  const fetchChecklist = async () => {
    try {
      const trip = await tripService.getTrip(tripId);
      if (trip.checklist && Array.isArray(trip.checklist)) {
        setItems(trip.checklist);
      }
    } catch (error) {
      console.error('Failed to fetch checklist:', error);
    }
  };

  const toggleItem = async (itemId: string) => {
    const newItems = items.map(item =>
      item.id === itemId ? { ...item, isChecked: !item.isChecked } : item
    );
    setItems(newItems);

    if (tripId) {
      try {
        await tripService.updateChecklist(tripId, { items: newItems });
      } catch (error) {
        console.error('Failed to update checklist:', error);
      }
    }
  };

  const toggleCategory = (key: string) => {
    setExpandedCategories(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const totalItems = items.length;
  const checkedItems = items.filter(i => i.isChecked).length;

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]}>
      <View style={styles.headerBar}>
        <AnimatedButton onPress={() => navigation.goBack()} style={[styles.backBtn, { backgroundColor: theme.surface }]}>
          <ArrowLeft size={24} color={theme.text} />
        </AnimatedButton>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: theme.text }]}>Trip Checklist</Text>
          {tripTitle && (
            <Text style={[styles.tripTitle, { color: theme.textSecondary }]} numberOfLines={1}>{tripTitle}</Text>
          )}
        </View>
      </View>

      <View style={[styles.progressCard, { backgroundColor: theme.surface }]}>
        <ClipboardCheck size={24} color={theme.primary} />
        <Text style={[styles.progressText, { color: theme.text }]}>
          {checkedItems} of {totalItems} items checked
        </Text>
        <View style={[styles.progressBar, { backgroundColor: theme.border }]}>
          <View style={[styles.progressFill, {
            backgroundColor: theme.primary,
            width: totalItems > 0 ? `${(checkedItems / totalItems) * 100}%` : '0%',
          }]} />
        </View>
      </View>

      <ScrollView style={styles.container}>
        {CATEGORIES.map(({ key, label, icon: Icon }) => {
          const categoryItems = items.filter(i => i.category === key);
          const catChecked = categoryItems.filter(i => i.isChecked).length;
          const isExpanded = expandedCategories.includes(key);

          return (
            <View key={key} style={[styles.categoryCard, { backgroundColor: theme.surface }]}>
              <TouchableOpacity style={styles.categoryHeader} onPress={() => toggleCategory(key)}>
                <Icon size={20} color={theme.text} />
                <Text style={[styles.categoryTitle, { color: theme.text }]}>{label}</Text>
                <Text style={[styles.categoryCount, { color: theme.textSecondary }]}>{catChecked}/{categoryItems.length}</Text>
                {isExpanded ? <ChevronDown size={18} color={theme.textSecondary} /> : <ChevronRight size={18} color={theme.textSecondary} />}
              </TouchableOpacity>

              {isExpanded && categoryItems.map((item) => (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.checklistItem, { borderTopColor: theme.border }]}
                  onPress={() => toggleItem(item.id)}
                >
                  <View style={[styles.checkbox, {
                    backgroundColor: item.isChecked ? theme.primary : 'transparent',
                    borderColor: item.isChecked ? theme.primary : theme.border,
                  }]}>
                    {item.isChecked && <Text style={[styles.checkmark, { color: theme.onPrimary }]}>✓</Text>}
                  </View>
                  <View style={styles.itemContent}>
                    <Text style={[styles.itemText, {
                      color: item.isChecked ? theme.textTertiary : theme.text,
                      textDecorationLine: item.isChecked ? 'line-through' : 'none',
                    }]}>{item.text}</Text>
                    {item.notes ? (
                      <Text style={[styles.itemNotes, { color: theme.textTertiary }]}>{item.notes}</Text>
                    ) : null}
                  </View>
                  {item.isRequired && (
                    <View style={[styles.requiredBadge, { backgroundColor: '#ff444422' }]}>
                      <Text style={styles.requiredText}>Required</Text>
                    </View>
                  )}
                </TouchableOpacity>
              ))}
            </View>
          );
        })}
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 24 },
  headerBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24, paddingVertical: 12 },
  backBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  headerTitle: { fontSize: 20, fontFamily: 'OpenSans_700Bold' },
  tripTitle: { fontSize: 13, fontFamily: 'OpenSans_400Regular' },
  progressCard: {
    flexDirection: 'row', alignItems: 'center', padding: 16, borderRadius: 20, marginHorizontal: 24, marginBottom: 24, gap: 12,
  },
  progressText: { flex: 1, fontSize: 14, fontFamily: 'OpenSans_600SemiBold' },
  progressBar: { height: 6, borderRadius: 3, flex: 1 },
  progressFill: { height: 6, borderRadius: 3 },
  categoryCard: { borderRadius: 20, marginBottom: 16, overflow: 'hidden' },
  categoryHeader: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 10 },
  categoryTitle: { flex: 1, fontSize: 16, fontFamily: 'OpenSans_700Bold' },
  categoryCount: { fontSize: 14, fontFamily: 'OpenSans_600SemiBold' },
  checklistItem: {
    flexDirection: 'row', alignItems: 'center', padding: 16, paddingTop: 12, borderTopWidth: 1, gap: 12,
  },
  checkbox: {
    width: 24, height: 24, borderRadius: 6, borderWidth: 2, justifyContent: 'center', alignItems: 'center',
  },
  checkmark: { fontSize: 14, fontFamily: 'OpenSans_700Bold' },
  itemContent: { flex: 1 },
  itemText: { fontSize: 15, fontFamily: 'OpenSans_600SemiBold' },
  itemNotes: { fontSize: 12, fontFamily: 'OpenSans_400Regular', marginTop: 2 },
  requiredBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  requiredText: { fontSize: 10, fontFamily: 'OpenSans_700Bold', color: '#ff4444' },
});
