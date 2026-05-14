import axios from 'axios';

// Replace with your computer's local IP address when running on a physical device.
// Example: http://192.168.1.100:3000
const API_URL = 'http://192.168.0.137:3000/api'; 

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
  login: async (credentials: any) => {
    const response = await api.post('/auth/login', credentials);
    return response.data;
  },
  register: async (data: any) => {
    const response = await api.post('/auth/register', data);
    return response.data;
  },
};

export const tripService = {
  createTrip: async (tripData: any) => {
    const response = await api.post('/trips', tripData);
    return response.data;
  },
  getUserTrips: async () => {
    const response = await api.get('/trips');
    return response.data;
  },
};

export const communityService = {
  getGroups: async () => {
    const response = await api.get('/groups');
    return response.data;
  },
  createGroup: async (data: any) => {
    const response = await api.post('/groups', data);
    return response.data;
  },
  joinGroup: async (id: string) => {
    const response = await api.post(`/groups/${id}/join`);
    return response.data;
  },
  getPosts: async () => {
    const response = await api.get('/posts');
    return response.data;
  },
  createPost: async (data: any) => {
    const response = await api.post('/posts', data);
    return response.data;
  },
};

export default api;
