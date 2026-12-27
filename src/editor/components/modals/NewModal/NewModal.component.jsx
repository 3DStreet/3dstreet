import React from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import Modal from '@shared/components/Modal/Modal.jsx';
import useStore from '@/store.js';
import styles from './NewModal.module.scss';
import { createBlankScene, inputStreetmix } from '@/editor/lib/SceneUtils.js';
import { Button } from '@/editor/components/elements';
import {
  Upload24Icon,
  ChatbotIcon,
  GeospatialIcon,
  ManagedStreetIcon
} from '@shared/icons';
import {
  createIntersection,
  createManagedStreetFromStreetObject
} from '@/editor/components/elements/AddLayerPanel/createLayerFunctions.js';
import { stroad60ftROW } from '@/editor/components/elements/AddLayerPanel/defaultStreets.js';
import posthog from 'posthog-js';

export const NewModal = () => {
  const intl = useIntl();
  const setModal = useStore((state) => state.setModal);
  const isOpen = useStore((state) => state.modal === 'new');
  const saveScene = useStore((state) => state.saveScene);
  const openRightPanelTab = useStore((state) => state.openRightPanelTab);

  React.useEffect(() => {
    if (isOpen) {
      // Track when New Modal is opened
      posthog.capture('new_modal_opened', {
        from_blank_scene: !STREET.utils.getCurrentSceneId(),
        timestamp: new Date().toISOString()
      });
    }
  }, [isOpen]);

  const onClose = () => {
    setModal(null);
  };

  const handleActionClick = async (actionType, actionData) => {
    // Track template selection
    posthog.capture('new_modal_template_selected', {
      template_type: actionType,
      template_title: actionData.title,
      had_existing_scene: !!STREET.utils.getCurrentSceneId(),
      timestamp: new Date().toISOString()
    });

    onClose();

    switch (actionType) {
      case 'basic_street':
        AFRAME.scenes[0].addEventListener(
          'newScene',
          () => {
            // Create managed street with default 60ft ROW
            createManagedStreetFromStreetObject('0 0 0', stroad60ftROW);
            // Save after creating the street
            setTimeout(() => {
              saveScene(true);
            }, 100);
            posthog.capture('scene_created_from_template', {
              template_type: 'basic_street',
              street_template: '60ft_ROW',
              timestamp: new Date().toISOString()
            });
          },
          { once: true }
        );
        createBlankScene();
        break;

      case 'streetmix':
        // Cancelled prompt: nothing was cleared, so nothing to save. The
        // listener can be added after the call because newScene only fires
        // once the street has loaded.
        if (!(await inputStreetmix())) break;
        AFRAME.scenes[0].addEventListener(
          'newScene',
          () => {
            saveScene(true);
            posthog.capture('scene_created_from_template', {
              template_type: 'streetmix_import',
              timestamp: new Date().toISOString()
            });
          },
          { once: true }
        );
        break;

      case 'geolocation':
        AFRAME.scenes[0].addEventListener(
          'newScene',
          () => {
            saveScene(true);
            // Open geo modal after scene is created
            setTimeout(() => setModal('geo'), 100);
            posthog.capture('scene_created_from_template', {
              template_type: 'geolocation',
              timestamp: new Date().toISOString()
            });
          },
          { once: true }
        );
        createBlankScene();
        break;

      case 'intersection':
        AFRAME.scenes[0].addEventListener(
          'newScene',
          () => {
            createIntersection('0 0 0');
            // Save after creating the intersection
            setTimeout(() => {
              saveScene(true);
            }, 100);
            posthog.capture('scene_created_from_template', {
              template_type: 'intersection',
              intersection_type: '90_degree',
              timestamp: new Date().toISOString()
            });
          },
          { once: true }
        );
        createBlankScene();
        break;

      case 'ai_assistant':
        AFRAME.scenes[0].addEventListener(
          'newScene',
          () => {
            saveScene(true);
            openRightPanelTab('console');
            posthog.capture('scene_created_from_template', {
              template_type: 'ai_assistant',
              ai_panel_opened: true,
              timestamp: new Date().toISOString()
            });
          },
          { once: true }
        );
        createBlankScene();
        break;

      case 'ai_generator':
        posthog.capture('ai_generator_opened_from_new_modal', {
          timestamp: new Date().toISOString()
        });
        window.open('/generator/', '_blank');
        break;

      default:
        break;
    }
  };

  const scenesData = [
    {
      title: intl.formatMessage({
        id: 'newModal.basicStreet.title',
        defaultMessage: 'Create a basic street'
      }),
      description: intl.formatMessage({
        id: 'newModal.basicStreet.description',
        defaultMessage: 'Start with a pre-configured street template'
      }),
      imagePath: '/ui_assets/cards/new-blank.jpg',
      actionType: 'basic_street',
      icon: <ManagedStreetIcon />
    },
    {
      title: intl.formatMessage({
        id: 'newModal.streetmix.title',
        defaultMessage: 'Import from Streetmix'
      }),
      description: intl.formatMessage({
        id: 'newModal.streetmix.description',
        defaultMessage: 'Import an existing Streetmix design'
      }),
      imagePath: '/ui_assets/cards/new-streetmix-import.jpg',
      actionType: 'streetmix',
      icon: (
        <img
          src="/ui_assets/cards/icons/streetmix24.png"
          alt="Streetmix"
          style={{ width: '32px', height: '32px' }}
        />
      )
    },
    {
      title: intl.formatMessage({
        id: 'newModal.geolocation.title',
        defaultMessage: 'Create from geolocation'
      }),
      description: intl.formatMessage({
        id: 'newModal.geolocation.description',
        defaultMessage: 'Start with maps and real-world context'
      }),
      imagePath: '/ui_assets/cards/new-blank.jpg',
      actionType: 'geolocation',
      icon: (
        <div style={{ transform: 'scale(1.5)' }}>
          <GeospatialIcon />
        </div>
      )
    },
    {
      title: intl.formatMessage({
        id: 'newModal.intersection.title',
        defaultMessage: 'Create intersection'
      }),
      description: intl.formatMessage({
        id: 'newModal.intersection.description',
        defaultMessage: 'Begin with a 90° street intersection'
      }),
      imagePath: '/ui_assets/cards/new-blank.jpg',
      actionType: 'intersection',
      icon: '➕'
    },
    {
      title: intl.formatMessage({
        id: 'newModal.aiAssistant.title',
        defaultMessage: 'Create with AI assistant'
      }),
      description: intl.formatMessage({
        id: 'newModal.aiAssistant.description',
        defaultMessage: 'Get help building your scene with AI'
      }),
      imagePath: '/ui_assets/cards/new-blank.jpg',
      actionType: 'ai_assistant',
      icon: <ChatbotIcon />
    },
    {
      title: intl.formatMessage({
        id: 'newModal.aiGenerator.title',
        defaultMessage: 'AI Image Generator'
      }),
      description: intl.formatMessage({
        id: 'newModal.aiGenerator.description',
        defaultMessage: 'Create street images with AI'
      }),
      imagePath: '/ui_assets/cards/new-blank.jpg',
      actionType: 'ai_generator',
      badge: 'new',
      icon: (
        <img
          src="/ui_assets/easel-generation.svg"
          alt="AI Generator"
          style={{ width: '30px', height: '30px' }}
        />
      )
    }
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={intl.formatMessage({
        id: 'newModal.title',
        defaultMessage: 'Create a New Scene'
      })}
      titleElement={
        <div className="flex items-center justify-between pr-4 pt-4">
          <div className="font-large text-center text-2xl">
            <FormattedMessage
              id="newModal.title"
              defaultMessage="Create a New Scene"
            />
          </div>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                setModal('scenes');
              }}
              leadingIcon={<Upload24Icon />}
            >
              <FormattedMessage
                id="newModal.openScene"
                defaultMessage="Open Scene"
              />
            </Button>
            <Button
              onClick={() => {
                onClose();
                posthog.capture('new_blank_scene_header_clicked', {
                  timestamp: new Date().toISOString()
                });
                AFRAME.scenes[0].addEventListener(
                  'newScene',
                  () => {
                    saveScene(true);
                    posthog.capture('scene_created_from_header', {
                      template_type: 'blank',
                      timestamp: new Date().toISOString()
                    });
                  },
                  { once: true }
                );
                createBlankScene();
              }}
            >
              <FormattedMessage
                id="newModal.newBlankScene"
                defaultMessage="New Blank Scene"
              />
            </Button>
          </div>
        </div>
      }
    >
      <div className={styles.wrapper}>
        <div className={styles.templatesSection}>
          <h3 className={styles.sectionTitle}>
            <FormattedMessage
              id="newModal.startWithTemplate"
              defaultMessage="Start with a template"
            />
          </h3>
          <div className={styles.cardsGrid}>
            {scenesData?.map((scene, index) => (
              <div
                key={index}
                className={styles.templateCard}
                onClick={() => handleActionClick(scene.actionType, scene)}
              >
                <div className={styles.cardIcon}>{scene.icon}</div>
                <div className={styles.cardContent}>
                  <div className={styles.cardTitleRow}>
                    <h4 className={styles.cardTitle}>{scene.title}</h4>
                    {scene.badge && (
                      <span className={styles.newPill}>{scene.badge}</span>
                    )}
                  </div>
                  <p className={styles.cardDescription}>{scene.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Onboarding section hidden for now
        <div className={styles.onboardingSection}>
          <h3 className={styles.sectionTitle}>Learn 3DStreet</h3>
          <div className={styles.onboardingOptions}>
            <button
              className={styles.onboardingButton}
              onClick={() => {
                posthog.capture('onboarding_clicked', { type: 'demo_video' });
                window.open(
                  'https://www.youtube.com/watch?v=YOUR_DEMO_VIDEO',
                  '_blank'
                );
              }}
            >
              <span className={styles.icon}>▶️</span>
              <span>Product demo video</span>
            </button>
            <button
              className={styles.onboardingButton}
              onClick={() => {
                posthog.capture('onboarding_clicked', { type: 'tour' });
                onClose();
                // TODO: Implement tour functionality
                dialog.alert({ message: 'Tour feature coming soon!' });
              }}
            >
              <span className={styles.icon}>👉</span>
              <span>Show me how (tour)</span>
            </button>
          </div>
        </div>
        */}
      </div>
    </Modal>
  );
};
