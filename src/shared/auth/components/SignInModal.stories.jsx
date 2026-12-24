import { SignInModal } from './SignInModal';
import { setLastSignInProvider } from '../lastSignInProvider';

export default {
  title: 'Shared/Auth/SignInModal',
  component: SignInModal,
  parameters: {
    layout: 'centered'
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div style={{ width: '600px', height: '400px' }}>
        <Story />
      </div>
    )
  ],
  argTypes: {
    isOpen: {
      description: 'Controls modal visibility',
      control: 'boolean'
    },
    message: {
      description: 'Custom message to display in the modal',
      control: 'text'
    },
    onClose: { action: 'closed' },
    onAnalytics: { action: 'analytics-event' },
    onNotification: { action: 'notification-sent' },
    onSuccess: { action: 'sign-in-success' }
  }
};

// Mock Firebase auth instance
const mockFirebaseAuth = {
  currentUser: null,
  signInWithPopup: async () => {
    return new Promise((resolve) => {
      setTimeout(() => {
        resolve({
          user: { uid: 'user123', email: 'user@example.com' }
        });
      }, 1000);
    });
  }
};

// Default open state
export const Default = {
  args: {
    isOpen: true,
    message: 'Save and share scenes with your 3DStreet account.',
    firebaseAuth: mockFirebaseAuth
  }
};

// Custom message
export const CustomMessage = {
  args: {
    isOpen: true,
    message: 'Generate images with AI using your 3DStreet account.',
    firebaseAuth: mockFirebaseAuth
  }
};

// Closed modal
export const Closed = {
  args: {
    isOpen: false,
    message: 'Save and share scenes with your 3DStreet account.',
    firebaseAuth: mockFirebaseAuth
  }
};

// Someone who signed in with Microsoft on this device before
export const LastUsed = {
  args: Default.args,
  decorators: [
    (Story) => {
      setLastSignInProvider('microsoft');
      return <Story />;
    }
  ]
};

// Long message example
export const LongMessage = {
  args: {
    isOpen: true,
    message:
      'Unlock premium features, save your work, and collaborate with your team. Your account gives you access to advanced tools and resources.',
    firebaseAuth: mockFirebaseAuth
  }
};
