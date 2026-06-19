import axios from 'axios';

const API_URL = 'http://192.168.0.101:3000/api';

const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const setAuthTokenHeader = (token: string | null) => {
  if (token) {
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common['Authorization'];
  }
};

export const authService = {
  login: async (credentials: { email: string; password: string }) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },
  register: async (data: { name: string; email: string; password: string }) => {
    const response = await api.post('/auth/register', data);
    return response.data;
  },
  getMe: async () => {
    const response = await api.get('/auth/me');
    return response.data;
  },
};

export const communityService = {
  getCommunities: async () => {
    const response = await api.get('/communities');
    return response.data;
  },
  getCommunity: async (id: string) => {
    const response = await api.get(`/communities/${id}`);
    return response.data;
  },
  createCommunity: async (data: { name: string; description: string }) => {
    const response = await api.post('/communities', data);
    return response.data;
  },
  joinCommunity: async (id: string) => {
    const response = await api.post(`/communities/${id}/join`);
    return response.data;
  },
  leaveCommunity: async (id: string) => {
    const response = await api.post(`/communities/${id}/leave`);
    return response.data;
  },
};

export const postService = {
  getPosts: async (params?: { communityId?: string }) => {
    const response = await api.get('/posts', { params });
    return response.data;
  },
  createPost: async (data: { content: string; communityId?: string }) => {
    const response = await api.post('/posts', data);
    return response.data;
  },
  getComments: async (postId: string) => {
    const response = await api.get(`/posts/${postId}/comments`);
    return response.data;
  },
  addComment: async (postId: string, data: { content: string }) => {
    const response = await api.post(`/posts/${postId}/comments`, data);
    return response.data;
  },
};

export const rideService = {
  getRides: async (params?: { communityId?: string }) => {
    const response = await api.get('/rides', { params });
    return response.data;
  },
  getRide: async (id: string) => {
    const response = await api.get(`/rides/${id}`);
    return response.data;
  },
  createRide: async (data: any) => {
    const response = await api.post('/rides', data);
    return response.data;
  },
  joinRide: async (id: string) => {
    const response = await api.post(`/rides/${id}/join`);
    return response.data;
  },
  leaveRide: async (id: string) => {
    const response = await api.post(`/rides/${id}/leave`);
    return response.data;
  },
  updateTracking: async (id: string, data: { latitude: number; longitude: number }) => {
    const response = await api.post(`/rides/${id}/tracking`, data);
    return response.data;
  },
  getTracking: async (id: string) => {
    const response = await api.get(`/rides/${id}/tracking`);
    return response.data;
  },
};

export const tripService = {
  getTrips: async () => {
    const response = await api.get('/trips');
    return response.data;
  },
  getTrip: async (id: string) => {
    const response = await api.get(`/trips/${id}`);
    return response.data;
  },
  createTrip: async (data: any) => {
    const response = await api.post('/trips', data);
    return response.data;
  },
  updateChecklist: async (id: string, data: { items: any[] }) => {
    const response = await api.put(`/trips/${id}/checklist`, data);
    return response.data;
  },
  deleteTrip: async (id: string) => {
    const response = await api.delete(`/trips/${id}`);
    return response.data;
  },
};

export const countryService = {
  getCountries: async () => {
    const response = await api.get('/countries');
    return response.data;
  },
  getCountry: async (code: string) => {
    const response = await api.get(`/countries/${code}`);
    return response.data;
  },
};

export const routingService = {
  getRoute: async (data: {
    start: { lat: number; lon: number };
    end: { lat: number; lon: number };
    waypoints?: { lat: number; lon: number }[];
    profileType: string;
  }) => {
    const response = await api.post('/routing/route', data);
    return response.data;
  },
};

export default api;
