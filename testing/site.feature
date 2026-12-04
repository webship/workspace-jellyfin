# A first feature for a Jellyfin project of the workspace, written by its plugin's testing setup: the admin signs in,
# a movie and a track of the project's own media play from the server's own stream, a search finds a track, an API key
# opens the API, and nothing is asked of another site. The step pack (@webship-js/jellyfin-steps) has more: accounts,
# favorites, signing out, the activity log.
Feature: The project's media server
  The media plays from the server itself, and the server asks no other site.

  Scenario: A movie plays, and nothing is asked of another site
    Given I am signed in to the media server as its admin
    Then I should see the library "Movies" on the media server's home
    When I open the item "Webship Colour Bars (2026)" on the media server
    And I press play on the media server
    Then the media server should be playing the video "Webship Colour Bars (2026)"
    When I stop playback on the media server
    Then the media server should have sent no request outside its address

  Scenario: A track plays, and a search finds it
    Given I am signed in to the media server as its admin
    When I open the item "Webship Tones" on the media server
    And I press play on the media server
    Then the media server should be playing the track "Tone 220 Hz"
    When I stop playback on the media server
    And I search the media server for "Tone 440"
    Then the media server's search should show "Tone 440 Hz"

  Scenario: An API key opens the API, and no library fetches from the internet
    Given I am signed in to the media server as its admin
    When I create the API key "webship-first-feature" on the media server
    Then the media server's API should answer with the key "webship-first-feature"
    And the media server's API should refuse a request without a key
    And the media server's library "Movies" should fetch no metadata from the internet
    And the media server's library "Music" should fetch no metadata from the internet
    And the media server's plugin repository list should be empty
