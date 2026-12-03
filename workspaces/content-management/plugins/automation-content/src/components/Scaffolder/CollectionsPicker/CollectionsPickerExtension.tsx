import {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
  useLayoutEffect,
} from 'react';
import {
  FieldExtensionComponentProps,
  scaffolderApiRef,
} from '@backstage/plugin-scaffolder-react';
import {
  Button,
  TextField,
  Typography,
  Box,
  Chip,
  Card,
  CardContent,
  CircularProgress,
} from '@material-ui/core';
import {
  createGenerateClassName,
  makeStyles,
  StylesProvider,
} from '@material-ui/core/styles';
import Autocomplete from '@material-ui/lab/Autocomplete';
import AddIcon from '@material-ui/icons/Add';
import CloseIcon from '@material-ui/icons/Close';
import { CollectionItem } from './types';
import {
  errorApiRef,
  identityApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { rhAapAuthApiRef } from '@ansible/portal-extension-api';
import type { SourceVersionDetail } from '@ansible/automation-content-common';

function isSourceVersionDetail(v: unknown): v is SourceVersionDetail {
  return (
    typeof v === 'object' &&
    v !== null &&
    'ref' in v &&
    'label' in v &&
    'version' in v
  );
}

type Lookup = 'collections' | 'sources' | 'versions';
const lookupErrorMessages: Record<Lookup, string> = {
  collections:
    'Unable to load collections. Check your sign-in and catalog access, then retry.',
  sources:
    'Unable to load collection sources. Check your sign-in and catalog access, then retry.',
  versions:
    'Unable to load collection versions. Check your sign-in and catalog access, then retry.',
};

type VersionOption = {
  name: string;
  version?: string | null;
  label?: string;
};

const useStyles = makeStyles(theme => ({
  title: {
    fontSize: '1.2rem',
    fontWeight: 500,
    marginBottom: theme.spacing(1),
    color: theme.palette.text.primary,
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
  },
  addCollectionCard: {
    marginBottom: theme.spacing(3),
    borderRadius: theme.shape.borderRadius,
    boxShadow: theme.shadows[1],
  },
  cardTitle: {
    fontSize: '1rem',
    fontWeight: 500,
    marginBottom: theme.spacing(2),
    color: theme.palette.text.primary,
  },
  inputField: {
    marginBottom: theme.spacing(2),
  },
  addCollectionButton: {
    '&&': {
      width: '100%',
      marginTop: theme.spacing(1),
      padding: theme.spacing(1.5),
      textTransform: 'none',
      fontSize: '1rem',
    },
  },
  selectedCollectionsSection: {
    marginTop: theme.spacing(3),
  },
  selectedCollectionsTitle: {
    fontSize: '0.875rem',
    fontWeight: 500,
    marginBottom: theme.spacing(1),
    color: theme.palette.text.primary,
  },
  collectionsList: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: theme.spacing(1),
  },
  collectionChip: {
    marginBottom: theme.spacing(0.5),
  },
  collectionChipWrapper: {
    display: 'inline-block',
    cursor: 'pointer',
  },
}));

const CollectionsPickerContent = ({
  onChange,
  disabled,
  rawErrors = [],
  formData,
}: FieldExtensionComponentProps<CollectionItem[]>) => {
  const classes = useStyles();

  const [collections, setCollections] = useState<CollectionItem[] | any[]>(
    formData || [],
  );
  const [_editingIndex, setEditingIndex] = useState<number | null>(null); // NOSONAR - state value intentionally unused; only setter is needed
  const [_fieldErrors, setFieldErrors] = useState<Record<string, string>>({}); // NOSONAR - state value intentionally unused; only setter is needed

  // Autocomplete states
  const [availableCollections, setAvailableCollections] = useState<any[]>([]);
  const [availableSources, setAvailableSources] = useState<any[]>([]);
  const [availableVersions, setAvailableVersions] = useState<VersionOption[]>(
    [],
  );
  const [loadingCollections, setLoadingCollections] = useState(false);
  const [loadingSources, setLoadingSources] = useState(false);
  const [loadingVersions, setLoadingVersions] = useState(false);

  const [loadErrors, setLoadErrors] = useState<Partial<Record<Lookup, string>>>(
    {},
  );
  const collectionInputRef = useRef<HTMLInputElement>(null);
  const sourceInputRef = useRef<HTMLInputElement>(null);
  const versionInputRef = useRef<HTMLInputElement>(null);
  const lookupGenerations = useRef<Record<Lookup, number>>({
    collections: 0,
    sources: 0,
    versions: 0,
  });
  const startLookup = useCallback((lookup: Lookup) => {
    const generation = ++lookupGenerations.current[lookup];
    return () => lookupGenerations.current[lookup] === generation;
  }, []);
  useLayoutEffect(() => {
    const generations = lookupGenerations.current;
    return () => {
      // Invalidate during removal, before deferred passive-effect cleanup runs.
      generations.collections++;
      generations.sources++;
      generations.versions++;
    };
  }, []);
  const errorApi = useApi(errorApiRef);
  const clearLoadError = useCallback((lookup: Lookup) => {
    setLoadErrors(previous => ({ ...previous, [lookup]: undefined }));
  }, []);
  const resetVersionLookup = useCallback(() => {
    lookupGenerations.current.versions++;
    setLoadingVersions(false);
    clearLoadError('versions');
  }, [clearLoadError]);
  const resetDependentLookups = useCallback(() => {
    lookupGenerations.current.sources++;
    setLoadingSources(false);
    clearLoadError('sources');
    resetVersionLookup();
  }, [clearLoadError, resetVersionLookup]);
  const reportLoadError = useCallback(
    (lookup: Lookup) => {
      const message = lookupErrorMessages[lookup];
      setLoadErrors(previous => ({ ...previous, [lookup]: message }));
      // Report safe, actionable text rather than a response that could contain credentials.
      errorApi.post(new Error(message));
    },
    [errorApi],
  );

  // Form state
  const [selectedCollection, setSelectedCollection] = useState<string | null>(
    null,
  );
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);

  const aapAuth = useApi(rhAapAuthApiRef);
  const scaffolderApi = useApi(scaffolderApiRef);
  const identityApi = useApi(identityApiRef);
  const getBackstageIdentityToken = useCallback(async () => {
    const { token } = await identityApi.getCredentials();
    if (!token) {
      throw new Error('A verified Backstage user identity is required');
    }
    return token;
  }, [identityApi]);

  // Fetch collections for autocomplete
  const fetchCollections = useCallback(async () => {
    const isCurrent = startLookup('collections');
    clearLoadError('collections');
    try {
      setLoadingCollections(true);
      const token = await aapAuth.getAccessToken();
      const backstageIdentityToken = await getBackstageIdentityToken();
      if (!scaffolderApi.autocomplete) {
        throw new Error('Scaffolder autocomplete is unavailable');
      }
      const { results } = await scaffolderApi.autocomplete({
        token,
        resource: 'collections',
        provider: 'portal-catalog',
        context: {
          searchQuery: 'spec.type=ansible-collection',
          backstageIdentityToken,
        },
      });

      if (!isCurrent()) return;
      // Process results to extract unique collections with their versions and sources
      const processedCollections = results || [];
      setAvailableCollections(processedCollections);
    } catch {
      if (isCurrent()) {
        setAvailableCollections([]);
        reportLoadError('collections');
      }
    } finally {
      if (isCurrent()) setLoadingCollections(false);
    }
  }, [
    aapAuth,
    getBackstageIdentityToken,
    scaffolderApi,
    clearLoadError,
    reportLoadError,
    startLookup,
  ]);

  // Fetch sources when collection is selected
  const fetchSources = useCallback(
    async (collectionName: string) => {
      const isCurrent = startLookup('sources');
      setLoadingSources(false);
      clearLoadError('sources');
      if (!collectionName) {
        setAvailableSources([]);
        return;
      }

      // Find the selected collection from availableCollections
      const foundCollection = availableCollections.find(
        (col: any) => col.name === collectionName,
      );

      if (foundCollection?.sources?.length > 0) {
        // Use sources from the collection data
        setAvailableSources(
          foundCollection.sources.map((source: string) => ({
            name: source,
            id: source,
          })),
        );
      } else {
        // Fallback to API call if sources not available
        try {
          setLoadingSources(true);
          const token = await aapAuth.getAccessToken();
          const backstageIdentityToken = await getBackstageIdentityToken();
          if (!scaffolderApi.autocomplete) {
            throw new Error('Scaffolder autocomplete is unavailable');
          }
          const { results } = await scaffolderApi.autocomplete({
            token,
            resource: 'collection_sources',
            provider: 'portal-catalog',
            context: { collection: collectionName, backstageIdentityToken },
          });
          if (isCurrent()) setAvailableSources(results || []);
        } catch {
          if (isCurrent()) {
            setAvailableSources([]);
            reportLoadError('sources');
          }
        } finally {
          if (isCurrent()) setLoadingSources(false);
        }
      }
    },
    [
      aapAuth,
      getBackstageIdentityToken,
      scaffolderApi,
      availableCollections,
      clearLoadError,
      reportLoadError,
      startLookup,
    ],
  );

  // Fetch versions when source is selected
  const fetchVersions = useCallback(
    async (collectionName: string, sourceId: string) => {
      const isCurrent = startLookup('versions');
      setLoadingVersions(false);
      clearLoadError('versions');
      if (!collectionName || !sourceId) {
        setAvailableVersions([]);
        return;
      }
      // Find the selected collection from availableCollections
      const foundCollection = availableCollections.find(
        (col: any) => col.name === collectionName,
      );

      const rawVersions: unknown[] = foundCollection?.versions ?? [];
      const details = rawVersions.filter(isSourceVersionDetail);
      const hasPerSourceMetadata = details.some(
        (d: SourceVersionDetail) =>
          typeof d.source === 'string' && d.source.length > 0,
      );
      const detailsForSource = hasPerSourceMetadata
        ? details.filter((d: SourceVersionDetail) => d.source === sourceId)
        : details;
      const stringsOnly = rawVersions.filter(
        (v: unknown): v is string => typeof v === 'string',
      );
      const stringsForSource: string[] | undefined =
        foundCollection?.sourceVersions?.[sourceId];

      if (stringsForSource?.length && detailsForSource.length) {
        const byVersion = new Map<string, SourceVersionDetail[]>();
        for (const d of detailsForSource) {
          const key = d.version ?? '';
          const list = byVersion.get(key) ?? [];
          list.push(d);
          byVersion.set(key, list);
        }
        const detailKey = (d: SourceVersionDetail) =>
          [d.ref, d.version ?? '', d.label].join('\x1e');
        const usedDetailKeys = new Set<string>();
        const merged = stringsForSource.flatMap((v: string) => {
          const matches = byVersion.get(v);
          if (matches?.length) {
            return matches.map((d: SourceVersionDetail) => {
              usedDetailKeys.add(detailKey(d));
              return {
                name: d.label,
                version: d.version,
              };
            });
          }
          return [{ name: v, version: v }];
        });
        const extras = detailsForSource
          .filter(d => !usedDetailKeys.has(detailKey(d)))
          .map(d => ({ name: d.label, version: d.version }));
        setAvailableVersions([...merged, ...extras]);
      } else if (stringsForSource?.length) {
        const sourceVersions = foundCollection.sourceVersions[sourceId] || [];
        setAvailableVersions(
          sourceVersions.map((version: string) => ({
            name: version,
            version: version,
          })),
        );
      } else if (detailsForSource.length) {
        setAvailableVersions(
          detailsForSource.map((d: SourceVersionDetail) => ({
            name: d.label,
            version: d.version,
          })),
        );
      } else if (stringsOnly.length) {
        setAvailableVersions(
          stringsOnly.map((v: string) => ({
            name: v,
            version: v,
          })),
        );
      } else {
        // Fallback to API call
        try {
          setLoadingVersions(true);
          const token = await aapAuth.getAccessToken();
          const backstageIdentityToken = await getBackstageIdentityToken();
          if (!scaffolderApi.autocomplete) {
            throw new Error('Scaffolder autocomplete is unavailable');
          }
          const { results } = await scaffolderApi.autocomplete({
            token,
            resource: 'collection_versions',
            provider: 'portal-catalog',
            context: {
              collection: collectionName,
              source: sourceId,
              backstageIdentityToken,
            },
          });
          if (!isCurrent()) return;
          setAvailableVersions(
            (results || []).map((item: any) => {
              const rawVersion = item?.version || item?.name || item?.label;
              return {
                name: item?.name || item?.label || rawVersion || '',
                version: rawVersion || null,
              };
            }),
          );
        } catch {
          if (isCurrent()) {
            setAvailableVersions([]);
            reportLoadError('versions');
          }
        } finally {
          if (isCurrent()) setLoadingVersions(false);
        }
      }
    },
    [
      aapAuth,
      getBackstageIdentityToken,
      scaffolderApi,
      availableCollections,
      clearLoadError,
      reportLoadError,
      startLookup,
    ],
  );
  useEffect(() => {
    if (formData !== undefined) {
      setCollections(formData);
    }
  }, [formData]);

  // Load collections on mount
  useEffect(() => {
    void fetchCollections();
  }, [fetchCollections]);

  // Load sources when collection changes
  useEffect(() => {
    if (selectedCollection) {
      void fetchSources(selectedCollection);
    } else {
      setAvailableSources([]);
      setAvailableVersions([]);
    }
  }, [selectedCollection, fetchSources]);

  useEffect(() => {
    if (selectedCollection && selectedSource) {
      void fetchVersions(selectedCollection, selectedSource);
    } else {
      setAvailableVersions([]);
    }
  }, [selectedCollection, selectedSource, fetchVersions]);

  const handleAddCollection = () => {
    if (!selectedCollection?.trim() || !selectedSource?.trim()) {
      return;
    }

    const collectionToAdd: CollectionItem = {
      name: selectedCollection.trim(),
      source: selectedSource,
    };

    if (selectedVersion) {
      collectionToAdd.version = selectedVersion;
    }

    // Check if collection already exists
    const existingIndex = collections?.findIndex(
      c => c.name === collectionToAdd.name,
    );

    let updatedCollections: CollectionItem[];

    if (existingIndex === -1) {
      updatedCollections = [...collections, collectionToAdd];
    } else {
      updatedCollections = [...collections];
      updatedCollections[existingIndex] = collectionToAdd;
    }

    setCollections(updatedCollections);
    onChange(updatedCollections);

    resetDependentLookups();
    setSelectedCollection(null);
    setSelectedSource(null);
    setSelectedVersion(null);
    setFieldErrors({});
    setEditingIndex(null);
  };

  const handleRemoveCollection = (index: number) => {
    const updatedCollections = collections.filter((_, i) => i !== index);
    setCollections(updatedCollections);
    onChange(updatedCollections);
  };

  const handleEditCollection = (index: number) => {
    const collection = collections[index];
    if (collection.name !== selectedCollection) resetDependentLookups();
    else if (collection.source !== selectedSource) resetVersionLookup();
    setSelectedCollection(collection.name || null);
    setSelectedSource(collection.source || null);
    setSelectedVersion(collection.version || null);
    setEditingIndex(index);
  };

  const isAddButtonDisabled =
    !selectedCollection?.trim() || !selectedSource?.trim() || disabled;

  const versionAutocompleteValue = useMemo(():
    | VersionOption
    | string
    | null => {
    if (selectedVersion === null || selectedVersion === '') {
      return null;
    }
    const match = availableVersions.find(o => o.version === selectedVersion);
    if (match) {
      return match;
    }
    return { name: selectedVersion, version: selectedVersion };
  }, [selectedVersion, availableVersions]);

  const handleCollectionChange = (_event: any, newValue: any) => {
    const value =
      typeof newValue === 'string'
        ? newValue
        : newValue?.name || newValue?.label || null;
    // Invalidate synchronously: an old promise may settle before effects run.
    if (value !== selectedCollection) resetDependentLookups();
    else resetVersionLookup();
    setSelectedCollection(value);
    setSelectedSource(null);
    setAvailableSources(newValue?.sources || []);
    setSelectedVersion(null);
    setFieldErrors({});
  };

  return (
    <Box>
      <Card className={classes.addCollectionCard}>
        <CardContent>
          <Typography className={classes.cardTitle}>Add collection</Typography>

          {/* Collection Autocomplete */}
          <Autocomplete
            options={availableCollections}
            getOptionLabel={option => {
              if (typeof option === 'string') return option;
              return option?.name || option?.label || '';
            }}
            value={
              availableCollections.find(
                (col: any) => col?.name === selectedCollection,
              ) || null
            }
            onChange={handleCollectionChange}
            loading={loadingCollections}
            disabled={disabled}
            renderInput={params => (
              <TextField
                {...params}
                inputRef={collectionInputRef}
                label="Collection"
                error={Boolean(loadErrors.collections)}
                helperText={loadErrors.collections}
                placeholder="Search collection e.g., community.general"
                variant="outlined"
                className={classes.inputField}
                InputProps={{
                  ...params.InputProps,
                  endAdornment: (
                    <>
                      {loadingCollections ? (
                        <CircularProgress size={20} />
                      ) : null}
                      {params.InputProps.endAdornment}
                    </>
                  ),
                }}
              />
            )}
            noOptionsText="No collections found"
          />
          {loadErrors.collections && (
            <Button
              onClick={() => {
                collectionInputRef.current?.focus();
                void fetchCollections();
              }}
              disabled={disabled || loadingCollections}
            >
              Retry collections
            </Button>
          )}

          {/* Source Autocomplete */}
          <Autocomplete
            options={availableSources}
            getOptionLabel={option =>
              typeof option === 'string'
                ? option
                : option.name || option.label || ''
            }
            value={selectedSource}
            onChange={(_event, newValue) => {
              const value =
                typeof newValue === 'string'
                  ? newValue
                  : newValue?.name || newValue?.label || newValue?.id || null;
              if (value !== selectedSource) resetVersionLookup();
              setSelectedSource(value);
              setSelectedVersion(null);
            }}
            loading={loadingSources}
            disabled={disabled || !selectedCollection}
            freeSolo
            renderInput={params => (
              <TextField
                {...params}
                inputRef={sourceInputRef}
                label="Source"
                error={Boolean(loadErrors.sources)}
                helperText={loadErrors.sources}
                placeholder="Select source"
                variant="outlined"
                required
                className={classes.inputField}
                InputProps={{
                  ...params.InputProps,
                  endAdornment: (
                    <>
                      {loadingSources ? <CircularProgress size={20} /> : null}
                      {params.InputProps.endAdornment}
                    </>
                  ),
                }}
              />
            )}
            noOptionsText="No sources found"
          />
          {loadErrors.sources && (
            <Button
              onClick={() => {
                sourceInputRef.current?.focus();
                void fetchSources(selectedCollection!);
              }}
              disabled={disabled || loadingSources}
            >
              Retry sources
            </Button>
          )}

          {/* Version Autocomplete */}
          <Autocomplete
            options={availableVersions}
            getOptionLabel={option =>
              typeof option === 'string'
                ? option
                : option.name || option.label || option.version || ''
            }
            getOptionSelected={(option, value) => {
              if (value === null) {
                return false;
              }
              if (typeof value === 'string') {
                return (
                  option.version === value ||
                  option.name === value ||
                  option.label === value
                );
              }
              return (
                option.version === value.version && option.name === value.name
              );
            }}
            value={versionAutocompleteValue}
            onChange={(_event, newValue) => {
              if (newValue === null) {
                setSelectedVersion(null);
                return;
              }
              if (typeof newValue === 'string') {
                setSelectedVersion(newValue);
                return;
              }
              const v = newValue.name;
              setSelectedVersion(v === null ? null : String(v));
            }}
            loading={loadingVersions}
            disabled={disabled || !selectedSource}
            freeSolo
            renderInput={params => (
              <TextField
                {...params}
                inputRef={versionInputRef}
                label="Version"
                error={Boolean(loadErrors.versions)}
                helperText={loadErrors.versions}
                placeholder="Select version"
                variant="outlined"
                className={classes.inputField}
                InputProps={{
                  ...params.InputProps,
                  endAdornment: (
                    <>
                      {loadingVersions ? <CircularProgress size={20} /> : null}
                      {params.InputProps.endAdornment}
                    </>
                  ),
                }}
              />
            )}
            noOptionsText="No versions found"
          />
          {loadErrors.versions && (
            <Button
              onClick={() => {
                versionInputRef.current?.focus();
                void fetchVersions(selectedCollection!, selectedSource!);
              }}
              disabled={disabled || loadingVersions}
            >
              Retry versions
            </Button>
          )}

          {/* Add Collection Button */}
          <Button
            variant="contained"
            color="primary"
            onClick={handleAddCollection}
            disabled={isAddButtonDisabled}
            className={classes.addCollectionButton}
            startIcon={<AddIcon />}
          >
            Add collection
          </Button>
        </CardContent>
      </Card>

      {/* Selected Collections Section */}
      {collections.length > 0 && (
        <Box className={classes.selectedCollectionsSection}>
          <Typography className={classes.selectedCollectionsTitle}>
            Selected collections ({collections.length})
          </Typography>
          <Box className={classes.collectionsList}>
            {collections.map((collection, index) => {
              const displayLabel = collection.name || 'Unnamed';
              const chipKey = `${collection.name || 'unnamed'}-${index}`;
              return (
                <Box
                  key={chipKey}
                  onClick={() => !disabled && handleEditCollection(index)}
                  className={
                    disabled ? undefined : classes.collectionChipWrapper
                  }
                  style={{ display: 'inline-block' }}
                >
                  <Chip
                    label={displayLabel}
                    onDelete={e => {
                      e.stopPropagation();
                      handleRemoveCollection(index);
                    }}
                    deleteIcon={<CloseIcon />}
                    disabled={disabled}
                    color="primary"
                    variant="outlined"
                    className={classes.collectionChip}
                  />
                </Box>
              );
            })}
          </Box>
        </Box>
      )}

      {rawErrors.length > 0 && (
        <Typography
          color="error"
          variant="caption"
          style={{ marginTop: '8px', display: 'block' }}
        >
          {rawErrors.join(', ')}
        </Typography>
      )}
    </Box>
  );
};

// This field runs inside a dynamically composed host. Keep its MUI sheets and
// selectors separate so another plugin cannot reset its controls after loading.
// Disable inherited caches so closed menus can recreate and attach their sheets.
const generateFieldClassName = createGenerateClassName({
  seed: 'portal-collections-picker',
});
const fieldSheetsManager = new Map();

export function CollectionsPickerExtension(
  props: FieldExtensionComponentProps<CollectionItem[]>,
) {
  return (
    <StylesProvider
      generateClassName={generateFieldClassName}
      sheetsManager={fieldSheetsManager}
      sheetsCache={undefined}
    >
      <CollectionsPickerContent {...props} />
    </StylesProvider>
  );
}
