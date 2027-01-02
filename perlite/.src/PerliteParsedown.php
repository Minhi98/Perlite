<?php

/*!
 * Perlite v1.6.5 (https://github.com/secure-77/Perlite)
 * Author: sec77 (https://secure77.de)
 * Licensed under MIT (https://github.com/secure-77/Perlite/blob/main/LICENSE)
 */

namespace Perlite;

class PerliteParsedown extends Parsedown
{



    protected $path;
    protected $uriPath;
    protected $niceLinks;
    protected $allowedFileLinkTypes;
    protected $allowedImageTypes;

    # note embeds: the note being rendered (vault path, e.g. "/Folder/Note")
    # and the chain of embeds being rendered (cycle / depth protection)
    public $currentNote = null;
    protected static $embedStack = array();

    protected $footnoteCount = 0;
    protected $inlineFootnoteCount = 0;
    protected $inlineMarkerList = '!"*$_#&[:<>`~\\=%^';

    protected $InlineTypes = array(
        '"' => array('SpecialCharacter'),
        '!' => array('Image', 'InternalEmbed'),
        '&' => array('SpecialCharacter'),
        '*' => array('Emphasis'),
        ':' => array('Url'),
        '<' => array('UrlTag', 'EmailTag', 'Markup', 'SpecialCharacter'),
        '>' => array('SpecialCharacter'),
        '[' => array('FootnoteMarker', 'InternalMarkdownLink', 'Link', 'InternalLink'),
        '#' => array('Tag'),
        '$' => array('Katex'),
        '_' => array('Emphasis'),
        '`' => array('Code'),
        '~' => array('Strikethrough'),
        '\\' => array('EscapeSequence'),
        '=' => array('Highlight'),
        '%' => array('Hidden'),
        '^' => array('InlineFootnote'),
    );


    public function __construct(
        $path = '',
        $uriPath = '/',
        $niceLinks = false,
        array $allowedFileLinkTypes = array('mp4', 'm4a', 'pdf'),
        array $allowedImageTypes = array(
            'png',
            'jpg',
            'jpeg',
            'svg',
            'gif',
            'bmp',
            'tif',
            'tiff',
            'webp'
        )
    ) {

        $this->path = $path;
        $this->uriPath = $uriPath;
        $this->niceLinks = $niceLinks;
        $this->allowedFileLinkTypes = $allowedFileLinkTypes;
        $this->allowedImageTypes = $allowedImageTypes;

        $this->BlockTypes['!'] = array('NoteEmbed', 'YouTube');
        $this->BlockTypes['['] = array('Footnote', 'Reference');
    }

    function text($text)
    {
        # make sure no definitions are set
        $this->DefinitionData = array();
        $this->footnoteCount = 0;
        $this->inlineFootnoteCount = 0;

        # standardize line breaks
        $text = str_replace(array("\r\n", "\r"), "\n", $text);

        # remove surrounding line breaks
        $text = trim($text, "\n");

        # split text into lines
        $lines = explode("\n", $text);

        # YAML front matter
        $parsedYamlBlockText = "";
        if ($lines[0] === '---') {

            # search ending
            $yamlBlockArray = array_slice($lines, 1, count($lines));
            $endIndex = 0;
            foreach ($yamlBlockArray as $line) {
                $endIndex += 1;
                if ($line === '---') {
                    break;
                }
            }
            $yamlBlockArray = array_slice($lines, 0, $endIndex);
            $yamlBlockText = implode("\n", $yamlBlockArray);
            $lines = array_slice($lines, $endIndex + 1, count($lines));
            $parsedYamlBlockText = $this->yamlFrontmatter($yamlBlockText);
            # the "title" property is also passed on as the page's display title
            # (the properties box itself is hidden unless enabled in the settings)
            $noteTitle = $this->frontmatterTitle($yamlBlockText);
            if ($noteTitle !== '') {
                $parsedYamlBlockText = '<div class="perlite-note-title" style="display:none" data-title="'
                    . self::escape($noteTitle) . '"></div>' . $parsedYamlBlockText;
            }
        }

        # hide Obsidian block ids ("text ^my-block"), like Obsidian's reading view
        $lines = $this->hideBlockIds($lines);

        # iterate through lines to identify blocks
        $markup = $this->lines($lines);

        # cssclasses from front matter -> applied to the page by perlite.js
        if (isset($yamlBlockText)) {
            $cssClasses = $this->frontmatterCssClasses($yamlBlockText);
            if ($cssClasses !== '') {
                $markup = '<div class="perlite-cssclasses" style="display:none" data-cssclasses="'
                    . self::escape($cssClasses) . '"></div>' . $markup;
            }
        }

        # add front matter
        $markup = $parsedYamlBlockText . $markup;

        # add footnotes
        $markup .= $this->buildFootnotes();

        # trim line breaks
        $markup = trim($markup, "\n");

        return $markup;
    }

    # pretty url slug of a vault path, reversed by unslugURL() in perlite.js
    # "~" -> "%2580" (decodes to "%80"), "-" -> "~", " " -> "-"
    public static function slugPath(string $path): string
    {
        $path = str_replace('~', '%2580', $path);
        $path = str_replace('-', '~', $path);
        $path = str_replace(' ', '-', $path);

        return $path;
    }

    #
    # YAML Front Matter / Obsidian Properties
    # See: https://help.obsidian.md/Editing+and+formatting/Properties

    protected function yamlFrontmatter(string $yaml): string
    {
        $parsed = $this->parseSimpleYaml($yaml);

        if (empty($parsed)) {
            return '';
        }

        $propertiesHtml = '';
        foreach ($parsed as $key => $value) {
            $propertiesHtml .= $this->renderProperty((string) $key, $value);
        }

        return '
    <div class="mod-header">
        <div class="metadata-properties-heading">
            <div class="collapse-indicator collapse-icon">
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon right-triangle">
                    <path d="M3 8L12 17L21 8"></path>
                </svg>
            </div>
            <div class="metadata-properties-title">Properties</div>
        </div>
        <div class="metadata-container mod-error" tabindex="-1" data-property-count="' . count($parsed) . '">
            <div class="metadata-content">
                <div class="metadata-properties">'
            . $propertiesHtml . '
                </div>
            </div>
        </div>
    </div>';
    }

    protected function renderProperty(string $key, $value): string
    {
        $type = $this->getPropertyType($key, $value);
        [$iconClass, $iconPaths] = $this->getPropertyIcon($type);

        switch ($type) {
            case 'tags':
                $valueHtml = '<div class="multi-select-container">';
                foreach ($this->normalizeYamlList($value, true) as $tag) {
                    $valueHtml .= $this->element(array(
                        'name' => 'div',
                        'text' => '#' . $tag,
                        'handler' => 'line',
                        'attributes' => array('class' => 'multi-select-pill multi-select-pill-content'),
                    ));
                }
                $valueHtml .= '</div>';
                break;

            case 'aliases':
            case 'multitext':
                $valueHtml = '<div class="multi-select-container">';
                foreach ($this->normalizeYamlList($value) as $item) {
                    $valueHtml .= $this->element(array(
                        'name' => 'div',
                        'text' => $item,
                        'handler' => 'line',
                        'attributes' => array('class' => 'multi-select-pill multi-select-pill-content'),
                    ));
                }
                $valueHtml .= '</div>';
                break;

            case 'checkbox':
                $valueHtml = $this->element(array(
                    'name' => 'input',
                    'attributes' => array(
                        'class' => 'metadata-input-checkbox',
                        'type' => 'checkbox',
                        'checked' => $value ? 'checked' : null,
                        'disabled' => 'disabled',
                    ),
                ));
                break;

            case 'number':
                $valueHtml = $this->element(array(
                    'name' => 'input',
                    'attributes' => array(
                        'class' => 'metadata-input metadata-input-number',
                        'type' => 'number',
                        'value' => (string) $value,
                        'readonly' => 'readonly',
                    ),
                ));
                break;

            case 'date':
                $valueHtml = $this->element(array(
                    'name' => 'input',
                    'attributes' => array(
                        'class' => 'metadata-input metadata-input-text mod-date',
                        'type' => 'date',
                        'value' => $value,
                        'readonly' => 'readonly',
                    ),
                ));
                break;

            case 'datetime':
                preg_match('/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/', $value, $dm);
                $valueHtml = $this->element(array(
                    'name' => 'input',
                    'attributes' => array(
                        'class' => 'metadata-input metadata-input-text mod-datetime',
                        'type' => 'datetime-local',
                        'value' => $dm[1] . 'T' . $dm[2],
                        'readonly' => 'readonly',
                    ),
                ));
                break;

            default: // text
                $valueHtml = $this->element(array(
                    'name' => 'div',
                    'text' => is_scalar($value) ? (string) $value : '',
                    'handler' => 'line',
                    'attributes' => array('class' => 'metadata-input-longtext mod-truncate'),
                ));
        }

        $keyEscaped = htmlspecialchars($key, ENT_QUOTES, 'UTF-8');

        return '
        <div class="metadata-property" tabindex="0" data-property-key="' . $keyEscaped . '" data-property-type="' . $type . '">
            <div class="metadata-property-key">
                <span class="metadata-property-icon" aria-disabled="false">
                    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon ' . $iconClass . '">'
            . $iconPaths . '</svg>
                </span>
                <span class="metadata-text">' . $keyEscaped . '</span>
            </div>
            <div class="metadata-property-value">' . $valueHtml . '</div>
        </div>';
    }

    protected function getPropertyType(string $key, $value): string
    {
        $key = strtolower($key);

        if ($key === 'tags' || $key === 'tag') {
            return 'tags';
        }
        if ($key === 'aliases' || $key === 'alias') {
            return 'aliases';
        }
        if ($key === 'cssclasses' || $key === 'cssclass') {
            return 'multitext';
        }
        if (is_array($value)) {
            return empty($value) ? 'text' : 'multitext';
        }
        if (is_bool($value)) {
            return 'checkbox';
        }
        if (is_int($value) || is_float($value)) {
            return 'number';
        }
        if (is_string($value)) {
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
                return 'date';
            }
            if (preg_match('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/', $value)) {
                return 'datetime';
            }
        }

        return 'text';
    }

    protected function getPropertyIcon(string $type): array
    {
        return match ($type) {
            'aliases' => ['lucide-forward', '<polyline points="15 17 20 12 15 7"/><path d="M4 18v-2a4 4 0 0 1 4-4h12"/>'],
            'tags' => ['lucide-tags', '<path d="M9 5H2v7l6.29 6.29c.94.94 2.48.94 3.42 0l3.58-3.58c.94-.94.94-2.48 0-3.42L9 5Z"/><path d="M6 9.01V9"/><path d="m15 5 6.3 6.3a2.4 2.4 0 0 1 0 3.4L17 19"/>'],
            'multitext' => ['lucide-list', '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>'],
            'number' => ['lucide-binary', '<rect x="14" y="14" width="4" height="6" rx="2"/><rect x="6" y="4" width="4" height="6" rx="2"/><path d="M6 20h4"/><path d="M14 10h4"/><path d="M6 14h2v6"/><path d="M14 4h2v6"/>'],
            'checkbox' => ['lucide-check-square', '<polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'],
            'date' => ['lucide-calendar', '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>'],
            'datetime' => ['lucide-clock', '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'],
            default => ['lucide-text', '<path d="M17 6.1H3"/><path d="M21 12.1H3"/><path d="M15.1 18H3"/>'],
        };
    }

    # always returns a flat list of strings
    protected function normalizeYamlList($value, bool $isTags = false): array
    {
        if ($value === null || $value === '') {
            return [];
        }

        if (!is_array($value)) {
            // tags: "a, b" or "a b" / others: single value
            $value = $isTags ? preg_split('/[,\s]+/', (string) $value) : [$value];
        }

        $items = [];
        foreach ($value as $item) {
            if ($item === null || is_array($item)) {
                continue;
            }

            $item = is_bool($item) ? ($item ? 'true' : 'false') : trim((string) $item);

            if ($isTags) {
                $item = ltrim($item, '#');
            }

            if ($item !== '') {
                $items[] = $item;
            }
        }

        return $items;
    }

    protected function parseSimpleYaml(string $yaml): array
    {
        $lines = preg_split('/\R/', $yaml);
        $data = [];
        $currentKey = null;

        foreach ($lines as $line) {
            $line = rtrim($line);
            $trimmed = trim($line);

            // skip empty lines, delimiters and comments
            if ($trimmed === '' || $trimmed === '---' || str_starts_with($trimmed, '#')) {
                continue;
            }

            // list item of the current key: "  - value"
            if ($currentKey !== null && preg_match('/^\s*-(?:\s+(.*))?$/', $line, $matches)) {
                $item = $this->stripYamlComment($matches[1] ?? '');
                if ($item !== '') {
                    $data[$currentKey][] = $this->castYamlValue($item);
                }
                continue;
            }

            // top level key: "key: value" (key may contain spaces, value may contain ":")
            if (preg_match('/^([^\s#\-][^:]*?):(?:\s+(.*))?$/', $line, $matches)) {
                $key = trim($matches[1], " \"'");
                $value = $this->stripYamlComment($matches[2] ?? '');

                if ($value === '') {
                    // list follows (or empty value)
                    $data[$key] = [];
                    $currentKey = $key;
                } else {
                    $data[$key] = $this->parseYamlValue($value);
                    $currentKey = null;
                }

                continue;
            }

            // everything else (nested objects, block scalars) is ignored
        }

        return $data;
    }

    protected function parseYamlValue(string $value): mixed
    {
        $value = trim($value);

        // flow sequence: [a, b, "c, d"] — but not an unquoted wikilink [[...]]
        if (str_starts_with($value, '[') && !str_starts_with($value, '[[') && str_ends_with($value, ']')) {
            $inner = trim(substr($value, 1, -1));

            if ($inner === '') {
                return [];
            }

            $items = str_getcsv($inner, ',', '"', '');

            return array_values(array_filter(
                array_map(fn($item) => $this->castYamlValue(trim($item)), $items),
                fn($item) => $item !== '' && $item !== null
            ));
        }

        return $this->castYamlValue($value);
    }

    protected function stripYamlComment(string $value): string
    {
        $value = trim($value);

        // no comments inside quoted strings
        if ($value === '' || $value[0] === '"' || $value[0] === "'") {
            return $value;
        }

        return trim(preg_replace('/\s+#.*$/', '', $value));
    }

    protected function castYamlValue(string $value): mixed
    {
        $value = trim($value);

        // quoted strings stay strings (no type casting)
        if (strlen($value) >= 2 && ($value[0] === '"' || $value[0] === "'") && substr($value, -1) === $value[0]) {
            $inner = substr($value, 1, -1);

            return $value[0] === "'"
                ? str_replace("''", "'", $inner)
                : str_replace(array('\\"', '\\\\'), array('"', '\\'), $inner);
        }

        return match (strtolower($value)) {
            'true' => true,
            'false' => false,
            'null', '~' => null,
            default => is_numeric($value) ? ($value + 0) : $value,
        };
    }


    #
    # Callout (based on blockQuotes)
    # See: https://help.obsidian.md/How+to/Use+callouts


    # Callout Block
    protected function blockQuote($Line)
    {


        if (preg_match('/^>[ ]?(.*)/', $Line['text'], $matches)) {
            $Block = array(
                'element' => array(
                    'name' => 'blockquote',
                    'handler' => 'lines',
                    'text' => (array) $matches[1],
                ),
            );


            if (preg_match('/^>\s?\[\!(.*?)\](.*?)$/m', $Line['text'], $matches)) {
                # Obsidian syntax: [!type|meta1 meta2]  ->  type + data-callout-metadata
                # (needed for ITS-style callouts like [!cards|3], [!infobox|left], ...)
                $calloutParts = explode('|', $matches[1], 2);
                $type = strtolower(trim($calloutParts[0]));
                $metadata = isset($calloutParts[1]) ? trim($calloutParts[1]) : '';
                $title = trim($matches[2]);

                $calloutTitle = $title ?: ucfirst($type);

                # Handle collapsible callouts
                $calloutclass = 'callout';
                $calloutStyle = 'unset';
                $collapsibleIcon = array(
                    'name' => 'div',
                    'text' => ''
                );
                $isCollapsed = '';
                $needCollapseIcon = False;
                $isCollapsedIcon = '';
                $calloutTitleClass = 'callout-title-inner';

                if (substr($calloutTitle, 0, 1) == '+') {
                    $calloutTitle = substr($calloutTitle, 1);
                    $calloutclass = 'callout is-collapsible';
                    $calloutTitleClass = 'callout-title-inner is-collapsible';
                    $calloutStyle = 'unset';
                    $needCollapseIcon = True;
                }

                if (substr($calloutTitle, 0, 1) == '-') {
                    $calloutTitle = substr($calloutTitle, 1);
                    $calloutclass = 'callout is-collapsible is-collapsed';
                    $calloutStyle = 'none';
                    $isCollapsed = 'is-collapsed-callout';
                    $isCollapsedIcon = 'is-collapsed';
                    $calloutTitleClass = 'callout-title-inner is-collapsed';
                    $needCollapseIcon = True;
                }

                if ($needCollapseIcon) {
                    $collapsibleIcon = array(
                        'name' => 'div',
                        'attributes' => array('class' => 'callout-fold ' . $isCollapsedIcon),
                        'elements' => array(
                            # svg
                            array(
                                'name' => 'svg',
                                'attributes' => array(
                                    'xmlns' => 'http://www.w3.org/2000/svg',
                                    'width' => '24',
                                    'height' => '24',
                                    'viewBox' => '0 0 24 24',
                                    'fill' => 'none',
                                    'stroke' => 'currentColor',
                                    'stroke-width' => '2',
                                    'stroke-linecap' => 'round',
                                    'stroke-linejoin' => 'round',
                                    'class' => 'svg-icon lucide-chevron-down',
                                ),
                                # pathes and lines
                                'elements' => array(array('name' => '<path d="m6 9 6 6 6-6"/>')),
                            ),
                        ),
                    );
                }



                $Block = array(
                    'element' => array(
                        'name' => 'div',
                        'attributes' => array(
                            'data-callout' => $type,
                            'data-callout-metadata' => $metadata,
                            'class' => $calloutclass
                        ),
                        'elements' => array(
                            array(
                                'name' => 'div',
                                'attributes' => array('class' => 'callout-title'),
                                'elements' => array(
                                    # callout icon
                                    array(
                                        'name' => 'div',
                                        'attributes' => array('class' => 'callout-icon'),
                                        'elements' => array(
                                            # svg
                                            array(
                                                'name' => 'svg',
                                                'attributes' => array(
                                                    'xmlns' => 'http://www.w3.org/2000/svg',
                                                    'width' => '24',
                                                    'height' => '24',
                                                    'viewBox' => '0 0 24 24',
                                                    'fill' => 'none',
                                                    'stroke' => 'currentColor',
                                                    'stroke-width' => '2',
                                                    'stroke-linecap' => 'round',
                                                    'stroke-linejoin' => 'round',
                                                    'class' => $this->getCalloutIcon($type)[0],
                                                ),
                                                # pathes and lines
                                                'elements' => $this->getCalloutIcon($type)[1]
                                            ),
                                        ),
                                    ),
                                    # callout title
                                    array(
                                        'name' => 'div',
                                        'attributes' => array('class' => $calloutTitleClass),
                                        # inline like Obsidian (no <p> inside the title)
                                        'text' => trim($calloutTitle),
                                        'handler' => 'line',

                                    ),
                                    # collapsible icon
                                    $collapsibleIcon,
                                ),
                            ),
                            # callout content
                            array(
                                'name' => 'div',
                                'attributes' => array(
                                    'class' => 'callout-content ' . $isCollapsed,
                                ),
                                'handler' => 'lines',
                                'text' => array(),
                            ),


                        )
                    ),
                );
            }
        }


        return $Block;
    }

    # Callout Icons
    protected function getCalloutIcon($callType)
    {
        // default = info
        $class = 'svg-icon lucide-pencil';
        $pathes = array(
            array('name' => 'line x1="18" y1="2" x2="22" y2="6"'),
            array('name' => 'path d="M7.5 20.5 19 9l-4-4L3.5 16.5 2 22z"')
        );

        $callType = strtolower($callType);
        switch ($callType) {

            case 'abstract':
                $class = 'svg-icon lucide-clipboard-list';
                $pathes = array(
                    array('name' => 'rect x="8" y="2" width="8" height="4" rx="1" ry="1"'),
                    array('name' => 'path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"'),
                    array('name' => 'path d="M12 11h4"'),
                    array('name' => 'path d="M12 16h4"'),
                    array('name' => 'path d="M8 11h.01"'),
                    array('name' => 'path d="M8 16h.01"'),
                );
                break;
            case 'info':
                $class = 'svg-icon lucide-info';
                $pathes = array(
                    array('name' => 'circle cx="12" cy="12" r="10"'),
                    array('name' => 'line x1="12" y1="16" x2="12" y2="12"'),
                    array('name' => 'line x1="12" y1="8" x2="12.01" y2="8"'),
                );
                break;
            case 'todo':
                $class = 'svg-icon lucide-check-circle-2';
                $pathes = array(
                    array('name' => 'path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z"'),
                    array('name' => 'path d="m9 12 2 2 4-4"'),
                );
                break;
            case 'tip':
                $class = 'svg-icon lucide-flame';
                $pathes = array(
                    array('name' => 'path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"'),
                );
                break;
            case 'success':
                $class = 'svg-icon lucide-check';
                $pathes = array(
                    array('name' => 'polyline points="20 6 9 17 4 12"'),
                );
                break;
            case 'question':
                $class = 'svg-icon lucide-help-circle';
                $pathes = array(
                    array('name' => 'circle cx="12" cy="12" r="10"'),
                    array('name' => 'path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"'),
                    array('name' => 'line x1="12" y1="17" x2="12.01" y2="17"'),
                );
                break;
            case 'warning':
                $class = 'svg-icon lucide-alert-triangle';
                $pathes = array(
                    array('name' => 'path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"'),
                    array('name' => 'line x1="12" y1="9" x2="12" y2="13"'),
                    array('name' => 'line x1="12" y1="17" x2="12.01" y2="17"'),
                );
                break;
            case 'failure':
                $class = 'svg-icon lucide-x';
                $pathes = array(
                    array('name' => 'line x1="18" y1="6" x2="6" y2="18"'),
                    array('name' => 'line x1="6" y1="6" x2="18" y2="18"'),
                );
                break;
            case 'danger':
                $class = 'svg-icon lucide-zap';
                $pathes = array(
                    array('name' => 'polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"'),
                );
                break;
            case 'bug':
                $class = 'svg-icon lucide-bug';
                $pathes = array(
                    array('name' => 'rect x="8" y="6" width="8" height="14" rx="4"'),
                    array('name' => 'path d="m19 7-3 2"'),
                    array('name' => 'path d="m5 7 3 2"'),
                    array('name' => 'path d="m19 19-3-2"'),
                    array('name' => 'path d="m5 19 3-2"'),
                    array('name' => 'path d="M20 13h-4"'),
                    array('name' => 'path d="M4 13h4"'),
                    array('name' => 'path d="m10 4 1 2"'),
                    array('name' => 'path d="m14 4-1 2"'),
                );
                break;
            case 'example':
                $class = 'svg-icon lucide-list';
                $pathes = array(
                    array('name' => 'line x1="8" y1="6" x2="21" y2="6"'),
                    array('name' => 'line x1="8" y1="12" x2="21" y2="12"'),
                    array('name' => 'line x1="8" y1="18" x2="21" y2="18"'),
                    array('name' => 'line x1="3" y1="6" x2="3.01" y2="6"'),
                    array('name' => 'line x1="3" y1="12" x2="3.01" y2="12"'),
                    array('name' => 'line x1="3" y1="18" x2="3.01" y2="18"'),
                );
                break;
            case 'quote':
                $class = 'svg-icon lucide-quote';
                $pathes = array(
                    array('name' => 'path d="M3 21c3 0 7-1 7-8V5c0-1.25-.756-2.017-2-2H4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2 1 0 1 0 1 1v1c0 1-1 2-2 2s-1 .008-1 1.031V20c0 1 0 1 1 1z"'),
                    array('name' => 'path d="M15 21c3 0 7-1 7-8V5c0-1.25-.757-2.017-2-2h-4c-1.25 0-2 .75-2 1.972V11c0 1.25.75 2 2 2h.75c0 2.25.25 4-2.75 4v3c0 1 0 1 1 1z"'),
                );
                break;
        }

        return array($class, $pathes);
    }

    # Callout Block inner
    protected function blockQuoteContinue($Line, array $Block)
    {

        if ($Line['text'][0] === '>' and preg_match('/^>[ ]?(.*)/', $Line['text'], $matches)) {

            if (isset($Block['interrupted'])) {

                unset($Block['interrupted']);
            }


            $quoteContent = $matches[1];

            if (isset($Block['element']['elements'])) {
                $Block['element']['elements'][1]['text'][] = $quoteContent;
            } else {
                $Block['element']['text'][] = $quoteContent;
            }


            return $Block;
        }


        if (!isset($Block['interrupted'])) {

            if (isset($Block['element']['elements'])) {
                $Block['element']['elements'][1]['text'][] = $Line['text'];
            } else {
                $Block['element']['text'][] = $Line['text'];
            }

            return $Block;
        }
    }

    # blockHeader seperated from Tags
    protected function blockHeader($Line)
    {
        if (isset($Line['text'][1]) && ($Line['text'][1] === ' ' || $Line['text'][1] === '#')) {
            $level = 1;

            while (isset($Line['text'][$level]) and $Line['text'][$level] === '#') {
                $level++;
            }

            if ($level > 6) {
                return;
            }

            $text = trim($Line['text'], '# ');

            $Block = array(
                'element' => array(
                    'name' => 'h' . min(6, $level),
                    'text' => $text,
                    'handler' => 'line',
                ),
            );

            return $Block;
        }
    }

    protected function blockYouTube($Line)
    {

        if (!isset($Line['text'][1]) or $Line['text'][1] !== '[') {
            return;
        }

        $Line['text'] = substr($Line['text'], 1);

        $Link = $this->inlineLink($Line);


        if ($Link === null) {
            return;
        }

        // See: https://stackoverflow.com/a/64320469
        $yt = preg_match('%(?:youtube(?:-nocookie)?\.com/(?:[^/]+/.+/|(?:v|e(?:mbed)?)/|.*[?&]v=)|youtu\.be/)([^"&?/ ]{11})%i', $Link['element']['attributes']['href'], $match);

        if (!$yt) {
            return;
        }

        $youtubeId = $match[1];
        $Block = array(
            'element' => array(
                'name' => 'iframe',
                'text' => $Line['text'],
                'handler' => 'line',

                'attributes' => array(
                    'class' => 'external-embed mod-receives-events',
                    'sandbox' => 'allow-forms allow-presentation allow-same-origin allow-scripts allow-modals allow-popups',
                    'allow' => 'fullscreen',
                    'frameborder' => '0',
                    'src' => 'https://www.youtube.com/embed/' . $youtubeId,
                ),

            ),
        );

        return $Block;
    }

    # Don't treat indented fences (``` / ~~~) as indented code blocks,
    # so blockFencedCode() gets a chance (e.g. code blocks inside lists)
    protected function blockCode($Line, $Block = null)
    {
        if (preg_match('/^(`{3,}|~{3,})/', $Line['text'])) {
            return;
        }

        return parent::blockCode($Line, $Block);
    }

    # remember the indentation of the opening fence
    protected function blockFencedCode($Line)
    {
        $Block = parent::blockFencedCode($Line);

        if ($Block !== null) {
            $Block['fenceIndent'] = $Line['indent'];
        }

        return $Block;
    }

    # a line starting with a [[wikilink]] is never a link reference definition
    # ("[label]: url"), like in Obsidian. Dataview Serializer writes list rows as
    # "- [[Note.md|Note]]: value"; read as definitions, the rows disappeared and
    # later links to those notes turned into links to the value.
    protected function blockReference($Line)
    {
        if (str_starts_with($Line['text'], '[[')) {
            return;
        }
        return parent::blockReference($Line);
    }

    # HTML comments are hidden like in Obsidian's reading view, also with
    # HTML_SAFE_MODE (Dataview Serializer keeps its queries and result markers
    # in comments). In safe mode the comment is dropped instead of passed
    # through, so nothing written in it reaches the page.
    protected function blockComment($Line)
    {
        if (!$this->safeMode) {
            return parent::blockComment($Line);
        }
        if (!preg_match('/^<!--/', $Line['text'])) {
            return;
        }
        // "<!-- note --> more text": a paragraph (the comment part is dropped inline)
        if (strpos($Line['text'], '-->') !== false && !preg_match('/-->$/', $Line['text'])) {
            return;
        }
        $Block = array('markup' => '');
        if (preg_match('/-->$/', $Line['text'])) {
            $Block['closed'] = true;
        }
        return $Block;
    }

    protected function blockCommentContinue($Line, array $Block)
    {
        if (!$this->safeMode) {
            return parent::blockCommentContinue($Line, $Block);
        }
        if (isset($Block['closed'])) {
            return;
        }
        if (preg_match('/-->$/', $Line['text'])) {
            $Block['closed'] = true;
        }
        return $Block;
    }

    protected function inlineMarkup($Excerpt)
    {
        if ($this->safeMode && preg_match('/^<!---?[^>-](?:-?[^-])*-->/s', $Excerpt['text'], $matches)) {
            return array(
                'markup' => '',
                'extent' => strlen($matches[0]),
            );
        }
        return parent::inlineMarkup($Excerpt);
    }

    # Table cells and pipes: Parsedown splits a table's header row on every |,
    # so [[Note\|Label]] (and [[Note|Label]]) in a header broke into two cells,
    # and body rows split unescaped pipes inside links. Here a pipe that is
    # escaped (\|) or inside [[...]] is hidden from the cell splitting and put
    # back as \| afterwards (the link and embed code reads \| as the separator).
    # Pipes inside `code` are kept too (Parsedown already did that in body rows,
    # not in the header) and put back unchanged.
    private const TABLE_PIPE = "\x1A";
    private const TABLE_PIPE_CODE = "\x1B";

    protected function protectTablePipes($text)
    {
        $text = preg_replace_callback('/`[^`\n]+`/', function ($m) {
            return str_replace('|', self::TABLE_PIPE_CODE, $m[0]);
        }, $text);
        $text = str_replace('\\|', self::TABLE_PIPE, $text);
        return preg_replace_callback('/!?\[\[[^\]\n]*\]\]/', function ($m) {
            return str_replace('|', self::TABLE_PIPE, $m[0]);
        }, $text);
    }

    protected function restoreTablePipes(array &$elements)
    {
        foreach ($elements as &$element) {
            if (!is_array($element) || !isset($element['text'])) {
                continue;
            }
            if (is_string($element['text'])) {
                $element['text'] = str_replace(array(self::TABLE_PIPE, self::TABLE_PIPE_CODE), array('\\|', '|'), $element['text']);
            } elseif (is_array($element['text'])) {
                $this->restoreTablePipes($element['text']);
            }
        }
    }

    protected function blockTable($Line, ?array $Block = null)
    {
        if (isset($Block['element']['text']) && is_string($Block['element']['text'])) {
            $Block['element']['text'] = $this->protectTablePipes($Block['element']['text']);
        }
        $Line['text'] = $this->protectTablePipes($Line['text']);
        $Table = parent::blockTable($Line, $Block);
        if (isset($Table['element']['text']) && is_array($Table['element']['text'])) {
            $this->restoreTablePipes($Table['element']['text']);
        }
        return $Table;
    }

    protected function blockTableContinue($Line, array $Block)
    {
        $Line['text'] = $this->protectTablePipes($Line['text']);
        $Table = parent::blockTableContinue($Line, $Block);
        if (isset($Table['element']['text'][1]['text']) && is_array($Table['element']['text'][1]['text'])) {
            $this->restoreTablePipes($Table['element']['text'][1]['text']);
        }
        return $Table;
    }

    # tables sit in a box that scrolls sideways when a table is wider than the
    # page, so a wide table doesn't make the whole page scroll (Obsidian does
    # the same with its table wrapper)
    protected function blockTableComplete($Block)
    {
        $Block['element'] = array(
            'name' => 'div',
            'handler' => 'element',
            'attributes' => array('class' => 'perlite-table-wrapper'),
            'text' => $Block['element'],
        );
        return $Block;
    }

    # Obsidian Leaflet maps (```leaflet): a container perlite.js renders the map
    # into, with the block's source and the note it belongs to (for its links)
    protected function blockFencedCodeComplete($Block)
    {
        $Block = parent::blockFencedCodeComplete($Block);

        $class = $Block['element']['text']['attributes']['class'] ?? '';
        if ($class === 'language-leaflet') {
            $attributes = array(
                'class' => 'block-language-leaflet perlite-leaflet',
                'data-note' => $this->currentNotePath(),
            );
            // reserve the map's height (the plugin's default is 500px) so the
            // page doesn't shift when the map is drawn; % heights are worked
            // out in the browser
            $height = '500px';
            if (preg_match('/^\s*height\s*:\s*["\']?([^"\'\s]+)/mi', $Block['element']['text']['text'], $m)) {
                $height = preg_match('/^\d+(\.\d+)?px$/', $m[1]) ? $m[1] : null;
            }
            if ($height !== null) {
                $attributes['style'] = 'height: ' . $height;
            }
            $Block['element'] = array(
                'name' => 'div',
                'handler' => 'element',
                'attributes' => $attributes,
                'text' => array(
                    'name' => 'pre',
                    'handler' => 'element',
                    'attributes' => array('class' => 'perlite-leaflet-source'),
                    'text' => array(
                        'name' => 'code',
                        'text' => $Block['element']['text']['text'],
                    ),
                ),
            );
        }

        return $Block;
    }

    # strip the fence indentation from the code lines
    protected function blockFencedCodeContinue($Line, $Block)
    {
        if (!empty($Block['fenceIndent'])) {
            $Line['body'] = preg_replace(
                '/^[ ]{0,' . (int) $Block['fenceIndent'] . '}/',
                '',
                $Line['body']
            );
        }

        return parent::blockFencedCodeContinue($Line, $Block);
    }


    # handle highlight code
    protected function inlineHighlight($Excerpt)
    {
        $marker = $Excerpt['text'][1];

        if (preg_match('/^==(.+?)==/s', $Excerpt['text'], $matches)) {
            $content = $matches[1];
            $Inline = array(
                'extent' => strlen($matches[0]),
                'element' => array(
                    'name' => 'span',
                    'text' => $content,
                    'attributes' => array(
                        'class' => 'cm-highlight'
                    ),
                ),
            );

            return $Inline;
        }
    }

    # handle hidden code
    protected function inlineHidden($Excerpt)
    {
        $marker = $Excerpt['text'][1];

        if (preg_match('/^%%(.+?)%%/s', $Excerpt['text'], $matches)) {
            $content = "";
            $Inline = array(
                'extent' => strlen($matches[0]),
                'element' => array(
                    'name' => 'span',
                    'text' => $content,
                ),
            );

            return $Inline;
        }
    }

    # handle katex code
    protected function inlineKatex($Excerpt)
    {
        $marker = $Excerpt['text'][0];
        if (preg_match('/^(\\' . $marker . '+)[ ]*(.+?)[ ]*(?<!\\' . $marker . ')\1(?!\\' . $marker . ')/s', $Excerpt['text'], $matches)) {
            $text = $matches[0];
            $text = preg_replace("/[ ]*\n/", ' ', $text);

            $name = 'katex';
            if ($matches[1] === '$') {
                $name = 'katex-inline';
            }
            return array(
                'extent' => strlen($matches[0]),
                'element' => array(
                    'name' => $name,
                    'text' => $text,
                ),
            );
        }
    }

    # handle obsidian tags
    protected function inlineTag($Excerpt)
    {
        if (!isset($Excerpt['text'][1]) or $Excerpt['text'][0] !== '#') {
            return;
        }

        # ignore tags in links
        $len = strlen($Excerpt['context']);
        if ($len == 0) {
            return;
        }
        if (substr(trim($Excerpt['context']), -1) === ']') {
            return;
        }

        if (preg_match("/(^| )#[\w'-\/]+/ui", $Excerpt['context'], $matches, PREG_OFFSET_CAPTURE)) {
            $tag = $matches[0][0];

            $Inline = array(
                'extent' => strlen($matches[0][0]),
                'position' => $matches[0][1],
                'element' => array(
                    'name' => 'a',
                    'text' => $tag,
                    'attributes' => array(
                        'href' => $tag,
                        'class' => 'tag'
                    ),
                ),
            );

            return $Inline;
        }
    }

    protected function blockList($Line)
    {
        list($name, $pattern) = $Line['text'][0] <= '-' ? array('ul', '[*+-]') : array('ol', '[0-9]+[.]');

        if (preg_match('/^(' . $pattern . '[ ]+)(.*)/', $Line['text'], $matches)) {
            $Block = array(
                'indent' => $Line['indent'],
                'pattern' => $pattern,
                'element' => array(
                    'name' => $name,
                    'handler' => 'elements',
                ),
            );

            if ($name === 'ol') {
                $listStart = stristr($matches[0], '.', true);

                if ($listStart !== '1') {
                    $Block['element']['attributes'] = array('start' => $listStart);
                }
            }

            $Block['li'] = array(
                'name' => 'li',
                'handler' => 'li',
                'text' => array(
                    $matches[2],
                ),
            );

            $this->markTaskItem($Block);

            $Block['element']['text'][] = &$Block['li'];

            return $Block;
        }
    }

    # obsidian task items ("- [ ] todo", "- [x] done"), rendered like the reading view
    protected function taskMarker($text)
    {
        if (preg_match('/^\[([^\]])\](?:[ ]+|$)/u', $text, $matches)) {
            return $matches;
        }

        return null;
    }

    protected function markTaskItem(array &$Block)
    {
        $marker = $this->taskMarker($Block['li']['text'][0]);

        if ($marker === null) {
            return;
        }

        $isChecked = $marker[1] !== ' ';

        $Block['li']['attributes'] = array(
            'class' => $isChecked ? 'task-list-item is-checked' : 'task-list-item',
            'data-task' => $isChecked ? $marker[1] : '',
        );

        $Block['element']['attributes']['class'] = 'contains-task-list';
    }

    protected function li($lines)
    {
        $marker = isset($lines[0]) ? $this->taskMarker($lines[0]) : null;

        if ($marker === null) {
            return parent::li($lines);
        }

        $isChecked = $marker[1] !== ' ';

        $lines[0] = (string) substr($lines[0], strlen($marker[0]));

        $checkbox = $this->element(array(
            'name' => 'input',
            'attributes' => array(
                'type' => 'checkbox',
                'class' => 'task-list-item-checkbox',
                'data-task' => $isChecked ? $marker[1] : '',
                'checked' => $isChecked ? '' : null,
            ),
        ));

        $markup = parent::li($lines);

        # loose lists wrap the item in <p>, keep the checkbox inline with the text
        $trimmed = ltrim($markup);

        if (strncmp($trimmed, '<p>', 3) === 0) {
            return '<p>' . $checkbox . substr($trimmed, 3);
        }

        return $checkbox . $markup;
    }

    protected function blockListContinue($Line, array $Block)
    {
        $Block['indent'] = isset($Block['indent']) ? $Block['indent'] : '0';

        if ($Block['indent'] === $Line['indent'] and preg_match('/^' . $Block['pattern'] . '(?:[ ]+(.*)|$)/', $Line['text'], $matches)) {

            if (isset($Block['interrupted'])) {
                $Block['li']['text'][] = '';

                $Block['loose'] = true;

                unset($Block['interrupted']);
            }

            unset($Block['li']);

            $text = isset($matches[1]) ? $matches[1] : '';

            $Block['li'] = array(
                'name' => 'li',
                'handler' => 'li',
                'text' => array(
                    $text,
                ),
            );

            $this->markTaskItem($Block);

            $Block['element']['text'][] = &$Block['li'];

            return $Block;
        }

        if ($Line['text'][0] === '[' and $this->blockReference($Line)) {
            return $Block;
        }

        if (!isset($Block['interrupted'])) {
            if ($Line['indent'] <= $Block['indent'] && preg_match('/^[`~]{3,}/', $Line['text'])) {
                return null;
            }
            $text = preg_replace('/^[ ]{0,4}/', '', $Line['body']);

            $Block['li']['text'][] = $text;

            return $Block;
        }

        if ($Line['indent'] > 0) {
            $Block['li']['text'][] = '';

            $text = preg_replace('/^[ ]{0,4}/', '', $Line['body']);

            $Block['li']['text'][] = $text;

            unset($Block['interrupted']);

            return $Block;
        }
    }

    # handle external Urls
    protected function inlineUrl($Excerpt)
    {
        if ($this->urlsLinked !== true or !isset($Excerpt['text'][2]) or $Excerpt['text'][2] !== '/') {
            return;
        }

        if (preg_match('/\bhttps?:[\/]{2}[^\s<]+\b\/*/ui', $Excerpt['context'], $matches, PREG_OFFSET_CAPTURE)) {
            $url = $matches[0][0];

            $Inline = array(
                'extent' => strlen($matches[0][0]),
                'position' => $matches[0][1],
                'element' => array(
                    'name' => 'a',
                    'text' => $url,
                    'attributes' => array(
                        'href' => $url,
                        'class' => 'external-link perlite-external-link',
                        'target' => '_blank',
                        'rel' => 'noopener noreferrer',
                    ),
                ),
            );

            return $Inline;
        }
    }

    # handle external obsidian Urls
    protected function inlineLink($Excerpt)
    {
        // [[wikilinks]] are never Markdown links, not even reference-style ones
        if (str_starts_with($Excerpt['text'], '[[')) {
            return;
        }

        $Element = array(
            'name' => 'a',
            'handler' => 'line',
            'nonNestables' => array('Url', 'Link'),
            'text' => null,
            'attributes' => array(
                'href' => null,
                'title' => null,
                'class' => 'external-link perlite-external-link',
                'target' => '_blank',
                'rel' => 'noopener noreferrer',
            ),
        );

        $extent = 0;

        $remainder = $Excerpt['text'];

        if (preg_match('/\[((?:[^][]++|(?R))*+)\]/', $remainder, $matches)) {
            $Element['text'] = $matches[1];

            $extent += strlen($matches[0]);

            $remainder = substr($remainder, $extent);
        } else {
            return;
        }

        if (preg_match('/^[(]\s*+((?:[^ ()]++|[(][^ )]+[)])++)(?:[ ]+("[^"]*"|\'[^\']*\'))?\s*[)]/', $remainder, $matches)) {
            $Element['attributes']['href'] = $matches[1];

            if (isset($matches[2])) {
                $Element['attributes']['title'] = substr($matches[2], 1, -1);
            }

            $extent += strlen($matches[0]);
        } else {
            if (preg_match('/^\s*\[(.*?)\]/', $remainder, $matches)) {
                $definition = strlen($matches[1]) ? $matches[1] : $Element['text'];
                $definition = strtolower($definition);

                $extent += strlen($matches[0]);
            } else {
                $definition = strtolower($Element['text']);
            }

            if (!isset($this->DefinitionData['Reference'][$definition])) {
                return;
            }

            $Definition = $this->DefinitionData['Reference'][$definition];

            $Element['attributes']['href'] = $Definition['url'];
            $Element['attributes']['title'] = $Definition['title'];
        }

        # Markdown links to notes, e.g. [text](Folder/My%20Note.md) or
        # [![[image.png]]](Note.md#Heading), are internal links like in Obsidian:
        # same URL, class and tab as a [[wikilink]]. The link text is still parsed
        # normally, so an image inside the link keeps working.
        $internal = $this->markdownLinkToInternal((string) $Element['attributes']['href']);
        if ($internal !== null) {
            $Element['attributes']['href'] = $internal['href'];
            $Element['attributes']['class'] = $internal['class'];
            $Element['attributes']['target'] = null;
            $Element['attributes']['rel'] = null;
        }

        return array(
            'extent' => $extent,
            'element' => $Element,
        );
    }

    # Returns the internal link attributes for a markdown link target that points
    # at a note, or null for URLs, same-page anchors and links to files.
    protected function markdownLinkToInternal(string $href)
    {
        $href = trim($href);
        if ($href === '' || $href[0] === '#' || str_starts_with($href, '//')
            || preg_match('/^[a-z][a-z0-9+.-]*:/i', $href)) {
            return null;
        }

        $target = rawurldecode($href);
        $hashPos = strpos($target, '#');
        $file = $hashPos === false ? $target : substr($target, 0, $hashPos);
        $anchor = $hashPos === false ? '' : substr($target, $hashPos);

        # notes only: ".md" or no extension. Links to files (pdf, images, ...)
        # stay as they are. A numeric "extension" is part of a note name ("v1.5").
        $ext = pathinfo($file, PATHINFO_EXTENSION);
        if (strtolower($ext) === 'md') {
            $file = substr($file, 0, -3);
        } elseif ($ext !== '' && preg_match('/[a-z]/i', $ext)) {
            return null;
        }
        if (trim($file) === '' || str_contains($file, ']') || str_contains($file, '|')) {
            return null;
        }

        # build it exactly like a [[wikilink]] so both behave the same
        $link = $this->inlineInternalLink(array('text' => '[[' . $file . $anchor . ']]'));
        if ($link === null) {
            return null;
        }

        return array(
            'href' => $link['element']['attributes']['href'],
            'class' => $link['element']['attributes']['class'],
        );
    }

    # adjusted to support nested elements
    protected function element(array $Element)
    {
        if ($this->safeMode) {
            $Element = $this->sanitiseElement($Element);
        }

        $markup = '<' . $Element['name'];

        if (isset($Element['attributes'])) {
            foreach ($Element['attributes'] as $name => $value) {
                if ($value === null) {
                    continue;
                }

                $markup .= ' ' . $name . '="' . self::escape($value) . '"';
            }
        }

        $permitRawHtml = false;

        # nested element handling
        $closing = false;
        if (isset($Element['elements'])) {
            $markup .= '>';
            $markup .= $this->elements($Element['elements']);
            $closing = true;
        } elseif (isset($Element['text'])) {
            $text = $Element['text'];
        } elseif (isset($Element['rawHtml'])) {
            $text = $Element['rawHtml'];
            $allowRawHtmlInSafeMode = isset($Element['allowRawHtmlInSafeMode']) && $Element['allowRawHtmlInSafeMode'];
            $permitRawHtml = !$this->safeMode || $allowRawHtmlInSafeMode;
        }

        if (isset($text)) {
            $markup .= '>';

            if (!isset($Element['nonNestables'])) {
                $Element['nonNestables'] = array();
            }

            if (isset($Element['handler'])) {
                $markup .= $this->{$Element['handler']}($text, $Element['nonNestables']);
            } elseif (!$permitRawHtml) {
                $markup .= self::escape($text, true);
            } else {
                $markup .= $text;
            }

            $markup .= '</' . $Element['name'] . '>';
        } elseif ($closing) {
            $markup .= '</' . $Element['name'] . '>';
        } elseif ($this->isSelfClosingElement($Element['name'])) {
            $markup .= ' />';
        } else {
            # non-void elements must be closed explicitly (<div /> is an open <div> in HTML)
            $markup .= '></' . $Element['name'] . '>';
        }

        return $markup;
    }

    protected function isSelfClosingElement(string $name): bool
    {
        $tagName = strtolower(strtok($name, " \t"));

        // names like '<path d="..."/>' (used for the callout icons) stay as they are
        if (!preg_match('/^[a-z][a-z0-9-]*$/', $tagName)) {
            return true;
        }

        return in_array($tagName, array(
            // HTML void elements
            'area',
            'base',
            'br',
            'col',
            'embed',
            'hr',
            'img',
            'input',
            'link',
            'meta',
            'source',
            'track',
            'wbr',
            // SVG shapes (self-closing is valid in SVG)
            'path',
            'line',
            'circle',
            'rect',
            'polyline',
            'polygon',
            'ellipse',
        ), true);
    }

    # adjusted to handle interuppted quote blocks
    protected function lines(array $lines)
    {
        $CurrentBlock = null;

        foreach ($lines as $line) {
            if (chop($line) === '') {
                if (isset($CurrentBlock)) {
                    $CurrentBlock['interrupted'] = true;
                }

                continue;
            }

            if (strpos($line, "\t") !== false) {
                $parts = explode("\t", $line);

                $line = $parts[0];

                unset($parts[0]);

                foreach ($parts as $part) {
                    if (function_exists('mb_strlen')) {
                        $shortage = 4 - (mb_strlen($line, 'UTF-8') % 4);
                    } else {
                        $shortage = 4 - (strlen($line) % 4);
                    }

                    $line .= str_repeat(' ', $shortage);
                    $line .= $part;
                }
            }

            $indent = 0;

            while (isset($line[$indent]) and $line[$indent] === ' ') {
                $indent++;
            }

            $text = $indent > 0 ? substr($line, $indent) : $line;

            # ~

            $Line = array('body' => $line, 'indent' => $indent, 'text' => $text);

            # ~

            if (isset($CurrentBlock['continuable'])) {

                if ($CurrentBlock['type'] === 'Quote') {

                    if (!isset($CurrentBlock['interrupted'])) {
                        $Block = $this->{'block' . $CurrentBlock['type'] . 'Continue'}($Line, $CurrentBlock);
                        if (isset($Block)) {
                            $CurrentBlock = $Block;

                            continue;
                        } else {
                            if ($this->isBlockCompletable($CurrentBlock['type'])) {
                                $CurrentBlock = $this->{'block' . $CurrentBlock['type'] . 'Complete'}($CurrentBlock);
                            }
                        }
                    }
                } else {
                    $Block = $this->{'block' . $CurrentBlock['type'] . 'Continue'}($Line, $CurrentBlock);
                    if (isset($Block)) {
                        $CurrentBlock = $Block;

                        continue;
                    } else {
                        if ($this->isBlockCompletable($CurrentBlock['type'])) {
                            $CurrentBlock = $this->{'block' . $CurrentBlock['type'] . 'Complete'}($CurrentBlock);
                        }
                    }
                }
            }


            # ~

            $marker = $text[0];

            # ~

            $blockTypes = $this->unmarkedBlockTypes;

            if (isset($this->BlockTypes[$marker])) {
                foreach ($this->BlockTypes[$marker] as $blockType) {
                    $blockTypes[] = $blockType;
                }
            }

            #
            # ~

            foreach ($blockTypes as $blockType) {
                $Block = $this->{'block' . $blockType}($Line, $CurrentBlock);

                if (isset($Block)) {
                    $Block['type'] = $blockType;

                    if (!isset($Block['identified'])) {
                        $Blocks[] = $CurrentBlock;

                        $Block['identified'] = true;
                    }

                    if ($this->isBlockContinuable($blockType)) {
                        $Block['continuable'] = true;
                    }

                    $CurrentBlock = $Block;

                    continue 2;
                }
            }

            # ~

            if (isset($CurrentBlock) and !isset($CurrentBlock['type']) and !isset($CurrentBlock['interrupted'])) {
                $CurrentBlock['element']['text'] .= "\n" . $text;
            } else {
                $Blocks[] = $CurrentBlock;

                $CurrentBlock = $this->paragraph($Line);

                $CurrentBlock['identified'] = true;
            }
        }

        # ~

        if (isset($CurrentBlock['continuable']) and $this->isBlockCompletable($CurrentBlock['type'])) {
            $CurrentBlock = $this->{'block' . $CurrentBlock['type'] . 'Complete'}($CurrentBlock);
        }

        # ~

        $Blocks[] = $CurrentBlock;

        unset($Blocks[0]);

        # ~

        $markup = '';

        foreach ($Blocks as $Block) {
            if (isset($Block['hidden'])) {
                continue;
            }

            $markup .= "\n";
            $markup .= isset($Block['markup']) ? $Block['markup'] : $this->element($Block['element']);
        }

        $markup .= "\n";

        # ~

        return $markup;
    }

    protected function inlineInternalLink($Excerpt)
    {
        if (!preg_match('/^\[\[(.+?)\]\]/', $Excerpt['text'], $matches)) {
            return;
        }

        $raw = $matches[1];

        // Split Obsidian-style: file|label|popup
        // Strip backslash used to escape | in Markdown tables (e.g. [[file.md\|Label]])
        $parts = explode('|', $raw);
        $linkFile = rtrim($parts[0], '\\');

        $ext = pathinfo($linkFile, PATHINFO_EXTENSION);
        $openNewTab = false;

        if (in_array($ext, $this->allowedFileLinkTypes)) {
            $openNewTab = true;
        }

        $linkText = $parts[1] ?? $parts[0];
        $isPopup = isset($parts[2]);

        $popupClass = $isPopup ? ' internal-popup' : '';
        $popupIcon = $isPopup ? $this->popupIconSvg() : '';

        // Determine relative traversal
        $path = $this->path;


        if (str_starts_with($linkFile, '../')) {
            $depth = substr_count($linkFile, '../');
            $segments = explode('/', $this->path);
            $segments = array_slice($segments, 0, count($segments) - $depth);
            $path = implode('/', $segments);
            $linkFile = preg_replace('#^(\.\./)+#', '', $linkFile);
        }

        // use only the file name for nice links ([[Folder/Note]] → "Note"); a
        // label written in the link ([[Note|Dark Hunter / Essence]]) is kept as
        // written, slashes included, as in Obsidian
        if ($this->niceLinks == true && !isset($parts[1])) {
            $segments = explode('/', $linkText);
            $segments = array_slice($segments, count($segments) - 1, 1);
            $linkText = $segments[0];
        }

        // a heading on the page being viewed, written with the page's own name
        // ([[This Page#Heading]]): same as [[#Heading]], scroll within the page
        $samePageHeading = false;
        if (str_contains($linkFile, '#') && !str_starts_with($linkFile, '#') && $this->linksToCurrentPage(explode('#', $linkFile, 2)[0])) {
            $samePageHeading = true;
            $linkFile = substr($linkFile, strpos($linkFile, '#'));
            $raw = $linkFile;
        }

        // without an alias, show heading links like Obsidian:
        // [[Page#Heading]] -> "Page > Heading"; same page -> just "Heading"
        if (!isset($parts[1]) && str_contains($linkText, '#')) {
            if ($samePageHeading) {
                $linkText = substr($linkText, strpos($linkText, '#'));
            }
            $pieces = array_values(array_filter(array_map('trim', explode('#', $linkText)), 'strlen'));
            $linkText = implode(' > ', $pieces);
        }


        if ($openNewTab == false) {
            $segments = explode('/', $path);
            $segments = array_slice($segments, 1, count($segments));
            $path = implode('/', $segments);
        }

        // a note that doesn't exist relative to this one is looked up like
        // Obsidian does: from the vault root, then by name anywhere in the vault
        // (Dataview Serializer writes "Folder/Note.md" and shortest-path names);
        // a ".md" extension is dropped
        if ($openNewTab == false && !str_starts_with($raw, '#')) {
            $pieces = explode('#', $linkFile, 2);
            $page = preg_replace('/\.md$/i', '', $pieces[0]);
            $anchorPart = isset($pieces[1]) ? '#' . $pieces[1] : '';
            if ($page !== '') {
                $resolvedNote = $this->resolveLinkTarget($path, $page);
                if ($resolvedNote !== null) {
                    $path = '';
                    $linkFile = ltrim($resolvedNote, '/') . $anchorPart;
                } else {
                    $linkFile = $page . $anchorPart;
                }
            }
        }

        $urlPath = ltrim($path . '/' . $linkFile, '/');

        // a linked file (pdf, video…) is looked up like an embedded one
        if ($openNewTab) {
            $fileParts = explode('#', $linkFile, 2);
            $resolved = $this->resolveVaultFile($fileParts[0]);
            if ($resolved !== null) {
                $urlPath = ltrim(substr($this->vaultFileUrl($resolved), strlen($this->uriPath)), '/')
                    . (isset($fileParts[1]) ? '#' . $fileParts[1] : '');
            }
        }

        // Same-document anchor
        if (str_starts_with($raw, '#')) {
            return array(
                'extent' => strlen($matches[0]),
                'element' => array(
                    'name' => 'a',
                    'text' => $linkText,
                    'attributes' => array(
                        'href' => '#' . ltrim($linkFile, '#'),
                        'class' => 'internal-link' . $popupClass,
                    ),
                ),
            );
        }

        // URL normalization (ported exactly)
        if ($openNewTab == false) {
            $urlPath = str_replace('&amp;', '&', $urlPath);
            $urlPath = str_replace('%23', '#', $urlPath);
            $urlPath = self::slugPath($urlPath);
        }

        return array(
            'extent' => strlen($matches[0]),
            'element' => array(
                'name' => 'a',
                'handler' => 'line',
                'text' => $linkText,
                'attributes' => array(
                    'href' => $this->uriPath . $urlPath,
                    'class' => 'internal-link' . $popupClass,
                    'target' => $openNewTab ? '_blank' : null,
                    'rel' => $openNewTab ? 'noopener noreferrer' : null,
                ),
                'suffix' => $popupIcon,
            ),
        );
    }

    protected function inlineInternalMarkdownLink($Excerpt)
    {
        // Match [label](path) — but NOT external URLs
        if (!preg_match('/^\[([^\]]+)\]\(([^)]+)\)/', $Excerpt['text'], $m)) {
            return;
        }

        $label = $m[1];
        $path = trim($m[2]);

        // CommonMark angle-bracket destination: [label](<path with spaces.md>)
        if (str_starts_with($path, '<') && str_ends_with($path, '>')) {
            $path = substr($path, 1, -1);
        }

        // Obsidian alternative encoding for spaces: [label](path%20with%20spaces.md)
        $path = str_replace('%20', ' ', $path);

        // Reject external links / any URI scheme (http:, mailto:, tel:, obsidian:, ...)
        if (preg_match('#^[a-z][a-z0-9+.-]*:#i', $path)) {
            return;
        }

        // Reject protocol-relative URLs
        if (str_starts_with($path, '//')) {
            return;
        }

        // Remove .md extension (also before an anchor: note.md#heading -> note#heading)
        $path = preg_replace('/\.md(?=$|#)/i', '', $path);

        // Convert into Obsidian-style payload
        // [[path|label]]
        $synthetic = '[[' . $path . '|' . $label . ']]';

        // Delegate to inlineInternalLink()
        $result = $this->inlineInternalLink([
            'text' => $synthetic,
        ]);

        if ($result === null) {
            return;
        }

        // Adjust extent to original Markdown syntax length
        $result['extent'] = strlen($m[0]);

        return $result;
    }

    # handle standard markdown images: ![alt](path "title")
    # also supports Obsidian sizing: ![alt|300x200](path) / ![alt|300](path)
    protected function inlineImage($Excerpt)
    {
        if (!isset($Excerpt['text'][1]) || $Excerpt['text'][1] !== '[') {
            return;
        }

        // ![[...]] is handled by inlineInternalEmbed()
        if (isset($Excerpt['text'][2]) && $Excerpt['text'][2] === '[') {
            return;
        }

        // ![alt|options]() with an empty url (used in ITS templates): empty image
        if (preg_match('/^!\[([^\]]*)\]\(\s*\)/', $Excerpt['text'], $m)) {
            return array(
                'extent' => strlen($m[0]),
                'element' => array(
                    'name' => 'img',
                    'attributes' => array('src' => '', 'alt' => $m[1]),
                ),
            );
        }

        if (!preg_match(
            '/^!\[((?:[^\[\]]|\\\\.)*)\]\(\s*(<[^>]+>|(?:[^\s()]+|\([^\s()]*\))+)(?:\s+("[^"]*"|\'[^\']*\'))?\s*\)/',
            $Excerpt['text'],
            $m
        )) {
            // fallback: reference style images ![alt][ref]
            $Inline = parent::inlineImage($Excerpt);
            if ($Inline !== null) {
                unset(
                    $Inline['element']['attributes']['class'],
                    $Inline['element']['attributes']['target'],
                    $Inline['element']['attributes']['rel']
                );
            }
            return $Inline;
        }

        $alt = $m[1];
        $url = trim($m[2], '<>');
        $title = isset($m[3]) ? substr($m[3], 1, -1) : null;
        $extent = strlen($m[0]);

        // Obsidian size syntax in alt text: ![alt|300x200](...) or ![alt|300](...)
        $size = null;
        if (preg_match('/^(.*?)\|(\d*x\d*|\d+)$/', $alt, $sm)) {
            $alt = $sm[1];
            $size = ctype_digit($sm[2]) ? $sm[2] . 'x' : $sm[2];
        }

        /* ---------- external image (http, https, data:, //...) ---------- */
        if (preg_match('#^([a-z][a-z0-9+.-]*:|//)#i', $url)) {
            $attributes = array(
                'src' => $url,
                'alt' => $alt,
                'title' => $title,
            );

            if ($size !== null && preg_match('/^(\d*)x(\d*)$/', $size, $dm)) {
                $attributes['width'] = $dm[1] ?: null;
                $attributes['height'] = $dm[2] ?: null;
            }

            return array(
                'extent' => $extent,
                'element' => array(
                    'name' => 'img',
                    'attributes' => $attributes,
                ),
            );
        }

        /* ---------- local image (relative to current note) ---------- */
        // Obsidian encodes spaces etc. in markdown links (%20)
        $file = rawurldecode($url);

        // strip query string / leading "./"
        $file = preg_replace('/\?.*$/', '', $file);
        $file = preg_replace('#^(\./)+#', '', $file);

        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        if (!in_array($ext, $this->allowedImageTypes)) {
            return;
        }

        // "../" segments are resolved by the browser, since
        // buildInternalImage() produces an absolute src (uriPath + path + file)
        $Inline = $this->buildInternalImage(
            $file,
            array(
                'caption' => $alt !== '' ? $alt : null,
                'size' => $size,
                'align' => null,
            ),
            $extent
        );

        if ($title !== null) {
            $Inline['element']['elements'][0]['attributes']['title'] = $title;
        }

        return $Inline;
    }

    protected function inlineInternalEmbed($Excerpt)
    {
        if (!preg_match('/^!\[\[(.+?)\]\]/', $Excerpt['text'], $m)) {
            return;
        }

        # inside tables Obsidian writes the pipe escaped: ![[image.png\|options]]
        $raw = str_replace('\\|', '|', $m[1]);
        $parts = explode('|', $raw);

        $file = $parts[0];
        $mod1 = $parts[1] ?? null;
        $mod2 = $parts[2] ?? null;

        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        $src = rtrim($this->uriPath . $this->path, '/') . '/' . $file;
        if (in_array($ext, $this->allowedFileLinkTypes)) {
            $resolved = $this->resolveVaultFile($file);
            if ($resolved !== null) {
                $src = $this->vaultFileUrl($resolved);
            }
        }

        if (str_contains($file, '#')) {
            $ext = strtolower(pathinfo(explode('#', $file)[0], PATHINFO_EXTENSION));
        }

        /* ---------- Canvas (not embedded, rendered as internal link) ---------- */
        if ($ext === 'canvas') {
            $Inline = $this->inlineInternalLink(array('text' => substr($m[0], 1)));
            if ($Inline !== null) {
                $Inline['extent'] = strlen($m[0]);
            }
            return $Inline;
        }

        /* ---------- PDF ---------- */
        if ($ext === 'pdf') {
            return array(
                'extent' => strlen($m[0]),
                'element' => array(
                    'name' => 'embed',
                    'attributes' => array(
                        'src' => $src,
                        'type' => 'application/pdf',
                        'style' => 'min-height:100vh;width:100%',
                    ),
                ),
            );
        }

        /* ---------- Video / Audio ---------- */
        if (in_array($ext, array('mp4', 'm4a'))) {
            return array(
                'extent' => strlen($m[0]),
                'element' => array(
                    'name' => 'video',
                    'handler' => 'line',
                    'attributes' => array(
                        'controls' => true,
                        'src' => $src,
                        'type' => $ext === 'mp4' ? 'video/mp4' : 'audio/x-m4a',
                    ),
                    'text' =>
                    '<a class="internal-link" target="_blank" rel="noopener noreferrer" href="' .
                        $src . '">Download ' . basename($file) . '</a>',
                ),
            );
        }

        /* ---------- Image ---------- */
        if (in_array($ext, $this->allowedImageTypes)) {

            // Perlite syntax: image.png#caption=...&size=...
            if (str_contains($file, '#') && str_contains(explode('#', $file, 2)[1], '=')) {
                return $this->buildInternalImageFromFragment(
                    $file,
                    strlen($m[0])
                );
            }

            // Obsidian / ITS syntax: image.png#cap#wtiny|alt text|300
            // (the #fragment is kept on the embed's src, where ITS reads it)

            // syntax: image.png|Caption|300x200|center
            return $this->buildInternalImageFromLegacy(
                $raw,
                strlen($m[0])
            );
        }
    }

    protected function buildInternalImage(string $file, array $attrs, int $extent)
    {
        # "image.png#cap#right" -> file "image.png", embed src keeps the fragment
        $linkText = $file;
        $file = explode('#', $file, 2)[0];
        $resolved = $this->resolveVaultFile($file);
        $src = $resolved !== null ? $this->vaultFileUrl($resolved) : rtrim($this->uriPath . $this->path, '/') . '/' . $file;

        $class = 'images';
        $alt = $attrs['caption'] ?? 'image';
        $width = null;
        $height = null;

        if (!empty($attrs['align'])) {
            $class .= ' ' . $attrs['align'];
        }

        # Obsidian sizes: 300 (width only) or 300x200
        if (!empty($attrs['size']) && preg_match('/^(\d*)(?:x(\d*))?$/', $attrs['size'], $m)) {
            $width = $m[1] ?: null;
            $height = ($m[2] ?? "") ?: null;
        }

        # Same structure as Obsidian's reading view, so theme/snippet selectors
        # (.image-embed[alt~=right], .image-embed[src*="#cap"], .image-embed > img)
        # match:  <span class="internal-embed media-embed image-embed" src alt><img></span>
        # It must be inline: a <p> wrapper would be nested inside the paragraph
        # Parsedown already opened, which browsers split into separate blocks.
        # "pop" keeps Perlite's click-to-zoom working.
        return [
            'extent' => $extent,
            'element' => [
                'name' => 'span',
                'attributes' => array_filter([
                    'class' => 'internal-embed media-embed image-embed is-loaded pop',
                    'src' => $linkText,
                    'alt' => $attrs['caption'] ?? null,
                    'width' => $width,
                    'height' => $height,
                ]),
                'elements' => [
                    [
                        'name' => 'img',
                        'attributes' => array_filter([
                            'src' => $src,
                            'class' => $class,
                            'alt' => $alt,
                            'width' => $width,
                            'height' => $height,
                        ]),
                    ],
                ],
            ],
        ];
    }

    protected function buildInternalImageFromFragment(string $file, int $extent)
    {
        [$file, $fragment] = explode('#', $file, 2);

        parse_str($fragment, $attrs);

        return $this->buildInternalImage(
            $file,
            [
                'caption' => $attrs['caption'] ?? null,
                'size' => $attrs['size'] ?? null,
                'align' => $attrs['align'] ?? null,
            ],
            $extent
        );
    }

    protected function buildInternalImageFromLegacy(string $raw, int $extent)
    {
        $parts = explode('|', $raw);
        $file = array_shift($parts);

        $attrs = [
            'caption' => null,
            'size' => null,
            'align' => null,
        ];

        # Like Obsidian: a size part (300 / 300x200) sets the size, all other
        # text becomes the alt text. Themes/snippets such as ITS image
        # adjustments style images by alt (e.g. img[alt*=right]), so the
        # modifiers must survive into alt.
        $altParts = array();
        foreach ($parts as $part) {
            $part = trim($part);
            if (preg_match('/^(\d+(x\d*)?|x\d+)$/', $part)) {
                $attrs['size'] = $part;
            } elseif ($part !== '') {
                $altParts[] = $part;
                # keep Perlite's own alignment classes working without a theme
                if (in_array($part, ['center', 'right'], true)) {
                    $attrs['align'] = $part;
                }
            }
        }
        if ($altParts) {
            $attrs['caption'] = implode('|', $altParts);
        }

        return $this->buildInternalImage($file, $attrs, $extent);
    }

    # remove "^block-id" markers at the end of lines (outside code blocks); they
    # are only targets for ![[Note#^block-id]] embeds
    protected function hideBlockIds(array $lines)
    {
        $inFence = false;
        foreach ($lines as $i => $line) {
            if (preg_match('/^\s*(```|~~~)/', $line)) {
                $inFence = !$inFence;
                continue;
            }
            if (!$inFence) {
                $lines[$i] = preg_replace('/(\S)[ \t]+\^[A-Za-z0-9-]+[ \t]*$/', '$1', $line);
            }
        }
        return $lines;
    }

    #
    # Front matter "title": a display title for the page, e.g. for characters a
    # file name can't contain ("Vestiges - Hearts Surpassing Heaven.md" with
    # title: "Vestiges: Hearts Surpassing Heaven")

    protected function frontmatterTitle(string $yaml)
    {
        if (!preg_match('/^title[ \t]*:[ \t]*(.*)$/mi', str_replace("\r", '', $yaml), $m)) {
            return '';
        }
        $value = trim($m[1]);
        if ($value === '' || $value[0] === '|' || $value[0] === '>') {
            return '';
        }
        if ($value[0] === '"' && preg_match('/^"((?:[^"\\\\]|\\\\.)*)"/', $value, $q)) {
            return trim(stripcslashes($q[1]));
        }
        if ($value[0] === "'" && preg_match("/^'((?:[^']|'')*)'/", $value, $q)) {
            return trim(str_replace("''", "'", $q[1]));
        }
        # plain value: " #" starts a YAML comment
        return trim(preg_replace('/\s+#.*$/', '', $value));
    }

    #
    # Front matter cssclasses (Obsidian: "cssclasses" list, legacy "cssclass")
    #   cssclasses: [a, b] | cssclasses: a, b | cssclasses:\n  - a\n  - b

    protected function frontmatterCssClasses(string $yaml)
    {
        $classes = array();
        $lines = explode("\n", str_replace("\r", '', $yaml));
        for ($i = 0; $i < count($lines); $i++) {
            if (!preg_match('/^(cssclasses|cssclass)\s*:\s*(.*)$/i', $lines[$i], $m)) {
                continue;
            }
            $value = trim($m[2]);
            if ($value === '') {
                # block list
                while (isset($lines[$i + 1]) && preg_match('/^\s*-\s*(.+)$/', $lines[$i + 1], $item)) {
                    $classes[] = $item[1];
                    $i++;
                }
            } else {
                $value = trim($value, '[]');
                foreach (preg_split('/[,\s]+/', $value) as $v) {
                    $classes[] = $v;
                }
            }
        }
        $clean = array();
        foreach ($classes as $c) {
            $c = trim($c, " \t'\"");
            if ($c !== '' && preg_match('/^[A-Za-z0-9_-]+$/', $c)) {
                $clean[] = $c;
            }
        }
        return implode(' ', array_unique($clean));
    }

    #
    # Note embeds (transclusion), rendered like Obsidian's reading view:
    #   ![[Note]]  ![[Note#Heading]]  ![[Note#^block-id]]  ![[Note|clean no-title]]
    # Only notes Perlite already serves ($avFiles) can be embedded, so hidden
    # folders stay hidden. Only whole-line embeds (a line with just the embed).

    protected function blockNoteEmbed($Line)
    {
        if (!preg_match('/^!\[\[([^\]]+)\]\]\s*$/', $Line['text'], $m)) {
            return;
        }

        $parts = explode('|', str_replace('\\|', '|', $m[1]));
        $target = trim(array_shift($parts));
        $alt = trim(implode('|', $parts));

        $hashPos = strpos($target, '#');
        $file = $hashPos === false ? $target : substr($target, 0, $hashPos);
        $sub = $hashPos === false ? '' : substr($target, $hashPos + 1);

        # images, pdf, video ... are handled by the inline embed code
        $ext = strtolower(pathinfo($file, PATHINFO_EXTENSION));
        $mediaTypes = array_merge($this->allowedImageTypes, $this->allowedFileLinkTypes,
            array('pdf', 'mp4', 'm4a', 'webm', 'mp3', 'wav', 'ogg', 'mov'));
        if ($ext !== '' && in_array($ext, $mediaTypes, true)) {
            return;
        }

        $html = $this->renderNoteEmbed($file, $sub, $target, $alt);
        if ($html === null) {
            return;
        }

        return array('markup' => $html);
    }

    protected function currentNotePath()
    {
        global $cleanFile;
        if ($this->currentNote !== null) {
            return $this->currentNote;
        }
        return is_string($cleanFile ?? null) ? $cleanFile : '';
    }

    # does a link's page part ("Page", "Folder/Page", "Page.md") point at the
    # note being viewed? Not inside embedded notes, where "this page" is a
    # different note than the one on screen.
    protected function linksToCurrentPage(string $page)
    {
        if ($this->currentNote !== null) {
            return false;
        }
        $current = $this->currentNotePath();
        $page = preg_replace('/\.md$/i', '', trim($page));
        if ($current === '' || $page === '') {
            return false;
        }
        if (str_contains($page, '/')) {
            $dir = substr($current, 0, (int) strrpos($current, '/'));
            return strcasecmp(self::normalizeVaultPath($dir . '/' . $page), $current) === 0
                || strcasecmp(self::normalizeVaultPath('/' . $page), $current) === 0;
        }
        return strcasecmp($page, basename($current)) === 0;
    }

    protected static function normalizeVaultPath(string $path)
    {
        $out = array();
        foreach (explode('/', $path) as $seg) {
            if ($seg === '' || $seg === '.') {
                continue;
            }
            if ($seg === '..') {
                array_pop($out);
                continue;
            }
            $out[] = $seg;
        }
        return '/' . implode('/', $out);
    }

    # a file (image, pdf, video…) a note links to, found like Obsidian does:
    # relative to the note's folder, from the vault root, then any file whose
    # path ends with the link (shortest path wins). So "assets/icon.png" in a
    # note one folder below "assets" still works, as it does in Obsidian.
    # Returns the vault path ("/Folder/file.png") or null.
    protected function resolveVaultFile(string $file)
    {
        global $rootDir, $startDir;
        $file = trim($file);
        if ($file === '' || !isset($rootDir) || preg_match('#^([a-z][a-z0-9+.-]*:|//)#i', $file)) {
            return null;
        }
        $folder = (string) substr((string) $this->path, strlen((string) $startDir));
        foreach (array($folder . '/' . $file, '/' . $file) as $candidate) {
            $candidate = self::normalizeVaultPath($candidate);
            if (is_file($rootDir . $candidate) && vaultAccess($rootDir . $candidate) === 'visible') {
                return $candidate;
            }
        }
        $suffix = strtolower('/' . ltrim(self::normalizeVaultPath($file), '/'));
        $best = null;
        foreach (self::vaultFiles() as $f) {
            if (substr(strtolower($f), -strlen($suffix)) === $suffix && ($best === null || strlen($f) < strlen($best))) {
                $best = $f;
            }
        }
        return $best;
    }

    # every file Perlite may serve (not in dot folders, inside the vault),
    # listed once per request and only when a link needs the search above
    protected static function vaultFiles()
    {
        global $rootDir;
        static $files = null;
        if ($files !== null) {
            return $files;
        }
        $files = array();
        $base = realpath($rootDir);
        if ($base === false) {
            return $files;
        }
        $iterator = new \RecursiveIteratorIterator(
            new \RecursiveCallbackFilterIterator(
                new \RecursiveDirectoryIterator($rootDir, \FilesystemIterator::SKIP_DOTS),
                function ($entry) {
                    return !str_starts_with($entry->getFilename(), '.');
                }
            )
        );
        foreach ($iterator as $entry) {
            if ($entry->isFile() && vaultAccess($entry->getPathname()) === 'visible') {
                $files[] = '/' . ltrim(str_replace('\\', '/', substr($entry->getPathname(), strlen($rootDir))), '/');
            }
        }
        return $files;
    }

    # the address a vault path is served at
    protected function vaultFileUrl(string $vaultPath)
    {
        global $startDir;
        return rtrim($this->uriPath . $startDir, '/') . $vaultPath;
    }

    # the note a link points to: the path relative to the linking note's
    # folder if it exists, otherwise resolveNote() (vault root, then by name)
    protected function resolveLinkTarget(string $folder, string $page)
    {
        global $avFiles;
        if (!is_array($avFiles) || !$avFiles) {
            return null;
        }
        $relative = self::normalizeVaultPath('/' . $folder . '/' . $page);
        if (in_array($relative, $avFiles, true)) {
            return $relative;
        }
        return $this->resolveNote($page);
    }

    # resolve like Obsidian: relative to the current note, from the vault
    # root, then by file name anywhere in the vault (shortest path wins)
    protected function resolveNote(string $file)
    {
        global $avFiles;
        if (!is_array($avFiles)) {
            return null;
        }

        $current = $this->currentNotePath();
        $file = preg_replace('/\.md$/i', '', trim($file));
        if ($file === '') {
            return in_array($current, $avFiles, true) ? $current : null;
        }

        $dir = ($current !== '' && strrpos($current, '/') !== false) ? substr($current, 0, strrpos($current, '/')) : '';
        foreach (array($dir . '/' . $file, '/' . $file) as $candidate) {
            $candidate = self::normalizeVaultPath($candidate);
            if (in_array($candidate, $avFiles, true)) {
                return $candidate;
            }
        }

        $suffix = strtolower('/' . ltrim(self::normalizeVaultPath($file), '/'));
        $best = null;
        foreach ($avFiles as $f) {
            if (substr(strtolower($f), -strlen($suffix)) === $suffix && ($best === null || strlen($f) < strlen($best))) {
                $best = $f;
            }
        }
        return $best;
    }

    protected function extractNoteSection(string $md, string $sub)
    {
        # drop front matter
        $md = preg_replace('/\A---\r?\n.*?\r?\n---\s*(\r?\n|\z)/s', '', str_replace("\r\n", "\n", $md));
        if ($sub === '') {
            return $md;
        }

        $subs = explode('#', $sub);
        $want = trim(end($subs));
        $lines = explode("\n", $md);

        # block reference: ![[Note#^id]]
        if (substr($want, 0, 1) === '^') {
            $id = preg_quote(substr($want, 1), '/');
            foreach ($lines as $i => $line) {
                if (!preg_match('/\s\^' . $id . '\s*$/', $line)) {
                    continue;
                }
                $start = $i;
                $end = $i;
                if (!preg_match('/^\s*([-*+]|\d+\.)\s/', $line)) {
                    while ($start > 0 && trim($lines[$start - 1]) !== '') {
                        $start--;
                    }
                }
                $block = array_slice($lines, $start, $end - $start + 1);
                $block[count($block) - 1] = preg_replace('/\s\^' . $id . '\s*$/', '', $block[count($block) - 1]);
                return implode("\n", $block);
            }
            return null;
        }

        # heading: from the heading to the next heading of the same or higher level
        $inFence = false;
        $level = null;
        $out = array();
        foreach ($lines as $line) {
            if (preg_match('/^\s*(```|~~~)/', $line)) {
                $inFence = !$inFence;
            }
            $isHeading = !$inFence && preg_match('/^(#{1,6})\s+(.*?)\s*#*\s*$/', $line, $h);
            if ($level === null) {
                if ($isHeading && strcasecmp(trim($h[2]), $want) === 0) {
                    $level = strlen($h[1]);
                    $out[] = $line;
                }
                continue;
            }
            if ($isHeading && strlen($h[1]) <= $level) {
                break;
            }
            $out[] = $line;
        }
        return $level === null ? null : implode("\n", $out);
    }

    protected function renderNoteEmbed(string $file, string $sub, string $target, string $alt)
    {
        global $rootDir, $startDir, $absolutePath;

        $note = $this->resolveNote($file);
        if ($note === null) {
            return null; # unknown note: fall back to Perlite's normal link
        }

        $key = $note . '#' . $sub;
        if (in_array($key, self::$embedStack, true) || count(self::$embedStack) >= 4) {
            return null;
        }

        $mdFile = $rootDir . $note . '.md';
        if (!is_file($mdFile) || !vaultReadable($mdFile)) {
            return null;
        }
        $rawNote = (string) file_get_contents($mdFile);
        $embedTitle = '';
        if (preg_match('/\A---\r?\n(.*?)\r?\n---\s*(\r?\n|\z)/s', $rawNote, $fm)) {
            $embedTitle = $this->frontmatterTitle($fm[1]);
        }
        $md = $this->extractNoteSection($rawNote, $sub);
        if ($md === null) {
            return null;
        }

        # render the embedded note with its own folder for relative links/images
        $noteDir = substr($note, 0, (int) strrpos($note, '/'));
        $path = !empty($absolutePath) ? $startDir : $startDir . $noteDir;
        $Parser = new static($path, $this->uriPath, $this->niceLinks, $this->allowedFileLinkTypes, $this->allowedImageTypes);
        $Parser->setSafeMode($this->safeMode);
        $Parser->setBreaksEnabled($this->breaksEnabled);
        $Parser->currentNote = $note;

        self::$embedStack[] = $key;
        try {
            $inner = $Parser->text($md);
        } finally {
            array_pop(self::$embedStack);
        }

        # link to the note, same URL format as Perlite's internal links
        $urlPath = ltrim($note, '/');
        $urlPath = str_replace('~', '%80', $urlPath);
        $urlPath = str_replace('-', '~', $urlPath);
        $urlPath = str_replace(' ', '-', $urlPath);
        $href = $this->uriPath . $urlPath . ($sub !== '' ? '#' . str_replace(' ', '_', ltrim(basename(str_replace('#', '/', $sub)), '^')) : '');

        $title = $embedTitle !== '' ? $embedTitle : basename($note);

        return '<div class="internal-embed markdown-embed inline-embed is-loaded" src="' . self::escape($target) . '"'
            . ($alt !== '' ? ' alt="' . self::escape($alt) . '"' : '') . '>'
            . '<div class="embed-title markdown-embed-title">' . self::escape($title) . '</div>'
            . '<div class="markdown-embed-content"><div class="markdown-preview-view markdown-rendered">'
            . '<div class="markdown-preview-sizer markdown-preview-section">' . "\n" . $inner . "\n" . '</div></div></div>'
            . '<a class="markdown-embed-link internal-link" href="' . self::escape($href) . '" aria-label="Open link">'
            . '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="svg-icon lucide-link"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>'
            . '</a></div>';
    }

    # Footnotes
    # See: https://help.obsidian.md/Editing+and+formatting/Basic+formatting+syntax#Footnotes

    protected function footnoteId($label)
    {
        return preg_replace('/[^A-Za-z0-9_-]+/', '-', $label);
    }

    # definition: [^label]: text
    protected function blockFootnote($Line)
    {
        if (preg_match('/^\[\^(.+?)\]:[ ]?(.*)$/', $Line['text'], $matches)) {
            return array(
                'label' => $matches[1],
                'text' => $matches[2],
                'hidden' => true,
            );
        }
    }

    protected function blockFootnoteContinue($Line, $Block)
    {
        // next footnote definition starts
        if ($Line['text'][0] === '[' && preg_match('/^\[\^(.+?)\]:/', $Line['text'])) {
            return;
        }

        // remove footnote indentation, keep nested indentation (e.g. code)
        $text = preg_replace('/^[ ]{0,4}/', '', $Line['body']);

        if (isset($Block['interrupted'])) {
            // after an empty line only indented lines belong to the footnote
            if ($Line['indent'] >= 4) {
                $Block['text'] .= "\n\n" . $text;
                unset($Block['interrupted']);

                return $Block;
            }

            return;
        }

        // lazy continuation (line directly below)
        $Block['text'] .= "\n" . $text;

        return $Block;
    }

    protected function blockFootnoteComplete($Block)
    {
        $this->DefinitionData['Footnote'][$Block['label']] = array(
            'text' => $Block['text'],
            'count' => 0,
            'number' => null,
        );

        return $Block;
    }

    # reference in text: [^label]
    protected function inlineFootnoteMarker($Excerpt)
    {
        if (!preg_match('/^\[\^(.+?)\]/', $Excerpt['text'], $matches)) {
            return;
        }

        $label = $matches[1];

        if (!isset($this->DefinitionData['Footnote'][$label])) {
            return;
        }

        $Footnote = $this->DefinitionData['Footnote'][$label];
        $Footnote['count']++;

        if ($Footnote['number'] === null) {
            $Footnote['number'] = ++$this->footnoteCount;
        }

        $this->DefinitionData['Footnote'][$label] = $Footnote;

        $id = $this->footnoteId($label);

        return array(
            'extent' => strlen($matches[0]),
            'element' => array(
                'name' => 'sup',
                'attributes' => array(
                    'id' => 'fnref-' . $Footnote['count'] . '-' . $id,
                    'class' => 'footnote-ref',
                ),
                'elements' => array(
                    array(
                        'name' => 'a',
                        'text' => '[' . $Footnote['number'] . ']',
                        'attributes' => array(
                            'href' => '#fn-' . $id,
                            'class' => 'footnote-link',
                        ),
                    ),
                ),
            ),
        );
    }

    # inline footnote: ^[text]
    protected function inlineInlineFootnote($Excerpt)
    {
        if (!isset($Excerpt['text'][1]) || $Excerpt['text'][1] !== '[') {
            return;
        }

        // supports nested brackets, e.g. ^[see [link](note.md)]
        if (!preg_match('/^\^(\[((?:[^\[\]]++|(?1))*)\])/', $Excerpt['text'], $matches)) {
            return;
        }

        $text = trim($matches[2]);

        if ($text === '') {
            return;
        }

        // register as regular footnote with generated label
        $label = 'inline-fn-' . (++$this->inlineFootnoteCount);

        $this->DefinitionData['Footnote'][$label] = array(
            'text' => $text,
            'count' => 0,
            'number' => null,
        );

        // delegate to regular footnote marker
        $Inline = $this->inlineFootnoteMarker(array(
            'text' => '[^' . $label . ']',
            'context' => '[^' . $label . ']',
        ));

        if ($Inline === null) {
            return;
        }

        // adjust extent to original syntax length
        $Inline['extent'] = strlen($matches[0]);

        return $Inline;
    }

    # footnote list at the end of the document
    protected function buildFootnotes()
    {
        if (empty($this->DefinitionData['Footnote'])) {
            return '';
        }

        // only footnotes that are referenced in the text
        $footnotes = array_filter(
            $this->DefinitionData['Footnote'],
            fn($footnote) => $footnote['number'] !== null
        );

        if (empty($footnotes)) {
            return '';
        }

        uasort($footnotes, fn($a, $b) => $a['number'] <=> $b['number']);

        $items = array();

        foreach ($footnotes as $label => $footnote) {
            $id = $this->footnoteId($label);

            // use lines() instead of text(), text() would reset DefinitionData
            $content = trim($this->lines(explode("\n", $footnote['text'])), "\n");

            $backLinks = array();
            for ($i = 1; $i <= $footnote['count']; $i++) {
                $backLinks[] = '<a href="#fnref-' . $i . '-' . $id . '" class="footnote-backref footnote-link">&#8617;&#65038;</a>';
            }
            $backLinks = implode(' ', $backLinks);

            // place back link(s) inside the last paragraph
            if (substr($content, -4) === '</p>') {
                $content = substr_replace($content, '&#160;' . $backLinks . '</p>', -4);
            } else {
                $content .= "\n<p>" . $backLinks . '</p>';
            }

            $items[] = array(
                'name' => 'li',
                'attributes' => array(
                    'id' => 'fn-' . $id,
                    'class' => 'footnote-item',
                ),
                'rawHtml' => "\n" . $content . "\n",
                'allowRawHtmlInSafeMode' => true,
            );
        }

        return "\n" . $this->element(array(
            'name' => 'section',
            'attributes' => array('class' => 'footnotes'),
            'elements' => array(
                array(
                    'name' => 'hr',
                    'attributes' => array('class' => 'footnotes-sep'),
                ),
                array(
                    'name' => 'ol',
                    'attributes' => array('class' => 'footnotes-list'),
                    'elements' => $items,
                ),
            ),
        ));
    }

    protected function popupIconSvg()
    {
        return '<svg class="popup-icon" xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M8 3H5a2 2 0 0 0-2 2v3"></path>
        <path d="M21 8V5a2 2 0 0 0-2-2h-3"></path>
        <path d="M3 16v3a2 2 0 0 0 2 2h3"></path>
        <path d="M16 21h3a2 2 0 0 0 2-2v-3"></path>
    </svg>';
    }
}
