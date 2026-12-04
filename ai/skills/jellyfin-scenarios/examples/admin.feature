Feature: Administering the media server
  As the media server's admin
  I want to give an app its own API key, and keep the server to itself
  So that apps reach it with a key of their own, and nothing is asked of other sites

  Scenario: An API key made in the dashboard opens the API
    Given I am signed in to the media server as its admin
    When I create the API key "webship-player" on the media server
    Then the media server should list the API key "webship-player"
    And the media server's API should answer with the key "webship-player"
    And the media server's API should refuse a request without a key

  Scenario: The server fetches nothing from the internet
    Then the media server's library "Movies" should fetch no metadata from the internet
    And the media server's library "Music" should fetch no metadata from the internet
    And the media server's plugin repository list should be empty
