Feature: Watching and listening on the media server
  As a person at home
  I want to find a movie or an album, play it and keep my favorites
  So that the media server plays what I choose, from its own address

  Scenario: A movie plays from the server's own stream
    Given I am signed in to the media server as its admin
    When I open the item "Webship Colour Bars (2026)" on the media server
    And I press play on the media server
    Then the media server should be playing the video "Webship Colour Bars (2026)"
    When I stop playback on the media server
    Then the media server's activity should show "is playing Webship Colour Bars (2026)"
    And the media server should have sent no request outside its address

  Scenario: An album lists its tracks and plays the first
    Given I am signed in to the media server as its admin
    When I open the item "Webship Tones" on the media server
    Then the media server's album should list the track "Tone 220 Hz"
    And the media server's album should list the track "Tone 440 Hz"
    When I press play on the media server
    Then the media server should be playing the track "Tone 220 Hz"
    When I stop playback on the media server
    Then the media server should have sent no request outside its address

  Scenario: A search finds a track and its artist
    Given I am signed in to the media server as its admin
    When I search the media server for "Tone 440"
    Then the media server's search should show "Tone 440 Hz"
    When I search the media server for "Circles"
    Then the media server's search should show "Webship Test Circles (2026)"

  Scenario: An account keeps a favorite of its own
    Given the media server has a user "webship-viewer"
    And I am signed in to the media server as "webship-viewer"
    When I open the item "Webship Test Circles (2026)" on the media server
    And I add the item to the media server's favorites
    Then the media server should have "Webship Test Circles (2026)" among my favorites
    And the media server should have sent no request outside its address
